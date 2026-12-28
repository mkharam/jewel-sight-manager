<#
  Amarsoft -> Jewel Sight Manager sales sync.

  Reads retail sales (trn_rtsal/trn_rtsaldet), returns (trn_rtsrt/trn_rtsrtdet) and the
  salesman list (mst_sman, shown in Amarsoft as "Carriers" / الناقلين) from every branch
  under M:\AMARSOFT\<branch>\<year>\ and posts them to the amarsoft-sync edge function,
  one request per branch.

  Read-only: the .dbf files are opened with Read access and full sharing, so Amarsoft
  keeps working and nothing is ever written to it.

  Each run resends the last -Days days, so missed runs (no internet, power cut) heal on
  the next one, and edits (e.g. a salesman added later) and deletions are picked up.
  -Full sends everything (first-time backfill). -DryRun writes the payloads to disk only.

  Runs every 5 minutes from the "Amarsoft Sales Sync" scheduled task.
  -Watch stays running (the "Amarsoft Live Sales" task) and sends a branch's new invoice seconds after
  Amarsoft saves it, so the customer's Wallet card changes while he is still at the counter.
#>
param(
    [string]$Root = 'M:\AMARSOFT',
    [int]$Days = 40,
    [switch]$Full,
    [switch]$DryRun,
    [switch]$Watch
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Home_ = Split-Path -Parent $MyInvocation.MyCommand.Path
$Endpoint = 'https://iiyaytfdxfvjcvzlnlpp.supabase.co/functions/v1/amarsoft-sync'
$LogFile = Join-Path $Home_ 'sync.log'
$arabic = [Text.Encoding]::GetEncoding(1256)

function Log([string]$msg) {
    $line = '{0:yyyy-MM-dd HH:mm:ss}  {1}' -f (Get-Date), $msg
    Write-Output $line
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

# -Deleted returns only the rows Amarsoft has marked deleted (FoxPro keeps them in the file until
# the table is packed): deleted invoices, and the old lines of invoices that were edited.
function Read-Dbf([string]$Path, [string[]]$Want, [switch]$Deleted) {
    $fs = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
    try {
        $br = New-Object IO.BinaryReader($fs)
        $head = $br.ReadBytes(32)
        $count = [BitConverter]::ToUInt32($head, 4)
        $headLen = [BitConverter]::ToUInt16($head, 8)
        $recLen = [BitConverter]::ToUInt16($head, 10)
        $fields = @(); $offset = 1
        while ($true) {
            $d = $br.ReadBytes(32)
            if ($d.Length -lt 32 -or $d[0] -eq 0x0D) { break }
            $name = [Text.Encoding]::ASCII.GetString($d, 0, 11).Trim([char]0)
            if ($Want -contains $name) { $fields += [pscustomobject]@{ Name = $name; Offset = $offset; Len = $d[16]; Type = [char]$d[11] } }
            $offset += $d[16]
        }
        $fs.Position = $headLen
        for ($i = 0; $i -lt $count; $i++) {
            $rec = $br.ReadBytes($recLen)
            if ($rec.Length -lt $recLen) { break }   # file grew/shrank while reading
            if (($rec[0] -eq 0x2A) -ne [bool]$Deleted) { continue }   # 0x2A = deleted in Amarsoft
            $row = @{}
            foreach ($f in $fields) {
                if ($f.Type -eq 'T') {
                    # FoxPro datetime: Julian day number + milliseconds since midnight, 4 bytes each.
                    $jd = [BitConverter]::ToInt32($rec, $f.Offset)
                    $ms = [BitConverter]::ToInt32($rec, $f.Offset + 4)
                    $row[$f.Name] = if ($jd -gt 0) { ([datetime]'1970-01-01').AddDays($jd - 2440588).AddMilliseconds($ms).ToString('yyyy-MM-ddTHH:mm:ss') } else { '' }
                } else {
                    $row[$f.Name] = $arabic.GetString($rec, $f.Offset, $f.Len).Trim()
                }
            }
            $row
        }
    } finally { $fs.Close() }
}

function To-Dirhams([string]$amount) {
    if (-not $amount) { return [long]0 }
    [long][math]::Round([math]::Abs([decimal]$amount) * 1000)
}

function To-Num([string]$value) {
    if (-not $value) { return 0 }
    [math]::Abs([decimal]$value)
}

# Customer names live in the guest list (ملف الضيوف); invoices only carry GUSCODE.
function Read-Guests([string]$yearPath) {
    $guests = @{}
    $path = Join-Path $yearPath 'guest.DBF'
    if (Test-Path $path) { foreach ($g in Read-Dbf $path @('GUSCODE', 'GUSDESCP', 'TEL1')) { $guests[$g.GUSCODE] = $g } }
    $guests
}

function Read-Branch($branch, [string]$fromKey) {
    $salesmen = @{}
    $invoices = New-Object System.Collections.Generic.List[object]
    $history = New-Object System.Collections.Generic.List[object]
    foreach ($year in Get-ChildItem $branch.FullName -Directory | Where-Object Name -match '^\d{4}$' | Sort-Object Name) {
        $smanFile = Join-Path $year.FullName 'mst_sman.dbf'
        if (Test-Path $smanFile) {
            foreach ($s in Read-Dbf $smanFile @('SMAN', 'SMANNAME', 'ISACTIVE')) {
                if ($s.SMAN) { $salesmen[$s.SMAN] = @{ branch = $branch.Name; sman = $s.SMAN; name = $s.SMANNAME; active = ($s.ISACTIVE -ne 'F') } }
            }
        }

        foreach ($src in @(@{ Head = 'trn_rtsal.dbf'; Det = 'trn_rtsaldet.dbf'; Kind = 'sale'; Sign = 1 },
                           @{ Head = 'trn_rtsrt.dbf'; Det = 'trn_rtsrtdet.dbf'; Kind = 'return'; Sign = -1 })) {
            $headPath = Join-Path $year.FullName $src.Head
            if (-not (Test-Path $headPath)) { continue }

            $guests = Read-Guests $year.FullName
            $lines = @{}
            $detPath = Join-Path $year.FullName $src.Det
            if (Test-Path $detPath) {
                foreach ($d in Read-Dbf $detPath @('TRNNO', 'TRNDATE', 'ITEMCODE', 'ITEMSUB', 'ITEMDESC', 'PCS', 'GROSSQTY', 'PUREQTY',
                                                   'PURITY', 'MD_RATEFC', 'MD_AMT', 'MTL_RATEFC', 'MTL_AMT', 'RATEFC', 'AMOUNT',
                                                   'DISCAMT', 'VATPER', 'VATAMT', 'SMAN')) {
                    if ($d.TRNDATE -lt $fromKey) { continue }
                    if (-not $lines.ContainsKey($d.TRNNO)) { $lines[$d.TRNNO] = New-Object System.Collections.Generic.List[object] }
                    $lines[$d.TRNNO].Add($d)
                }
            }

            $headCols = 'TRNNO', 'TRNDATE', 'SYS_DATE', 'SYS_TIME', 'SMAN', 'NETAMT', 'CURR', 'CUSTOMER', 'PHONENO', 'TEL1',
                        'GUSCODE', 'EIDNO', 'REFNO', 'REF', 'RATE', 'SRATE', 'GROSSQTY', 'PUREQTY', 'MD_AMT', 'MTL_AMT',
                        'GROSSAMT', 'DISC', 'VATAMT', 'LPRINTED',
                        'PARTYACC', 'PAIDAMT', 'PARTYACC2', 'PAIDAMT2', 'PARTYCODE3', 'PAIDAMT3',
                        'PARTYCODE4', 'PAIDAMT4', 'PARTYCODE5', 'PAIDAMT5'
            foreach ($r in Read-Dbf $headPath $headCols) {
                if (-not $r.TRNDATE -or $r.TRNDATE -lt $fromKey) { continue }
                $det = if ($lines.ContainsKey($r.TRNNO)) { $lines[$r.TRNNO] } else { @() }
                $sman = $r.SMAN
                if (-not $sman) { $sman = ($det | Where-Object { $_.SMAN } | Select-Object -First 1).SMAN }
                $items = @($det | ForEach-Object {
                    @{
                        code            = $_.ITEMCODE
                        tag             = $_.ITEMSUB
                        desc            = $_.ITEMDESC -replace '\s+', ' '
                        pcs             = To-Num $_.PCS
                        grams           = To-Num $_.GROSSQTY
                        pure_grams      = To-Num $_.PUREQTY
                        purity          = To-Num $_.PURITY
                        gold_rate       = To-Num $_.MTL_RATEFC
                        making_rate     = To-Num $_.MD_RATEFC
                        rate_per_gram   = To-Num $_.RATEFC
                        metal_dirhams   = To-Dirhams $_.MTL_AMT
                        making_dirhams  = To-Dirhams $_.MD_AMT
                        discount_dirhams = To-Dirhams $_.DISCAMT
                        vat_percent     = To-Num $_.VATPER
                        vat_dirhams     = To-Dirhams $_.VATAMT
                        sman            = $_.SMAN
                        amount_dirhams  = $src.Sign * (To-Dirhams $_.AMOUNT)
                    }
                })
                $guest = if ($r.GUSCODE -and $guests.ContainsKey($r.GUSCODE)) { $guests[$r.GUSCODE] } else { $null }
                $payments = @(@(@($r.PARTYACC, $r.PAIDAMT), @($r.PARTYACC2, $r.PAIDAMT2), @($r.PARTYCODE3, $r.PAIDAMT3),
                                @($r.PARTYCODE4, $r.PAIDAMT4), @($r.PARTYCODE5, $r.PAIDAMT5)) |
                    Where-Object { $_[0] -and (To-Dirhams $_[1]) -gt 0 } |
                    ForEach-Object { @{ account = $_[0]; amount_dirhams = To-Dirhams $_[1] } })
                $details = @{
                    customer         = if ($r.CUSTOMER) { $r.CUSTOMER } elseif ($guest) { $guest.GUSDESCP } else { $null }
                    phone            = if ($r.PHONENO) { $r.PHONENO } elseif ($r.TEL1) { $r.TEL1 } elseif ($guest) { $guest.TEL1 } else { $null }
                    guest_code       = $r.GUSCODE
                    id_no            = $r.EIDNO
                    ref_no           = if ($r.REFNO) { $r.REFNO } else { $r.REF }
                    gold_rate        = To-Num $r.RATE
                    silver_rate      = To-Num $r.SRATE
                    grams            = To-Num $r.GROSSQTY
                    pure_grams       = To-Num $r.PUREQTY
                    metal_dirhams    = To-Dirhams $r.MTL_AMT
                    making_dirhams   = To-Dirhams $r.MD_AMT
                    gross_dirhams    = To-Dirhams $r.GROSSAMT
                    discount_dirhams = To-Dirhams $r.DISC
                    vat_dirhams      = To-Dirhams $r.VATAMT
                    payments         = $payments
                    printed          = ($r.LPRINTED -eq 'T')
                    entered          = if ($r.SYS_DATE) { $r.SYS_DATE.Insert(6, '-').Insert(4, '-') + ' ' + $r.SYS_TIME } else { $null }
                }
                $invoices.Add(@{
                    branch      = $branch.Name
                    year        = $year.Name
                    kind        = $src.Kind
                    no          = $r.TRNNO
                    date        = $r.TRNDATE.Insert(6, '-').Insert(4, '-')
                    time        = $r.SYS_TIME
                    sman        = $sman
                    currency    = $r.CURR
                    net_dirhams = $src.Sign * (To-Dirhams $r.NETAMT)
                    items       = $items
                    details     = $details
                })
            }

            # What Amarsoft deleted but still keeps in the file: whole deleted invoices, and the old
            # lines of invoices that were edited. Identical copies (saved twice) count once.
            $live = @{}; foreach ($i in $invoices) { if ($i.year -eq $year.Name -and $i.kind -eq $src.Kind) { $live[$i.no] = $true } }
            $oldLines = @{}
            if (Test-Path $detPath) {
                foreach ($d in Read-Dbf $detPath @('TRNNO', 'TRNDATE', 'ITEMCODE', 'ITEMSUB', 'ITEMDESC', 'PCS', 'GROSSQTY', 'AMOUNT', 'SMAN') -Deleted) {
                    if (-not $d.TRNNO -or $d.TRNDATE -lt $fromKey) { continue }
                    if (-not $oldLines.ContainsKey($d.TRNNO)) { $oldLines[$d.TRNNO] = @{} }
                    $line = @{ code = $d.ITEMCODE; tag = $d.ITEMSUB; desc = ($d.ITEMDESC -replace '\s+', ' '); pcs = To-Num $d.PCS
                               grams = To-Num $d.GROSSQTY; amount_dirhams = $src.Sign * (To-Dirhams $d.AMOUNT); sman = $d.SMAN }
                    $oldLines[$d.TRNNO]["$($d.ITEMSUB)|$($d.GROSSQTY)|$($d.AMOUNT)|$($d.SMAN)"] = $line
                }
            }
            $deletedHeads = @{}
            foreach ($h in Read-Dbf $headPath @('TRNNO', 'TRNDATE', 'SYS_TIME', 'SMAN', 'NETAMT', 'CUSTOMER', 'PHONENO', 'GROSSQTY') -Deleted) {
                if (-not $h.TRNNO -or $h.TRNDATE -lt $fromKey) { continue }
                $deletedHeads["$($h.TRNNO)|$($h.NETAMT)|$($h.SMAN)|$($h.CUSTOMER)"] = $h
            }
            foreach ($h in $deletedHeads.Values) {
                $items = @(if ($oldLines.ContainsKey($h.TRNNO)) { $oldLines[$h.TRNNO].Values })
                $history.Add(@{
                    branch = $branch.Name; year = $year.Name; kind = $src.Kind; no = $h.TRNNO
                    source = if ($live.ContainsKey($h.TRNNO)) { 'old_version' } else { 'deleted' }
                    date = To-Date $h.TRNDATE; time = $h.SYS_TIME; sman = $h.SMAN; customer = $h.CUSTOMER; phone = $h.PHONENO
                    net_dirhams = $src.Sign * (To-Dirhams $h.NETAMT); items = $items
                })
                $oldLines.Remove($h.TRNNO)
            }
            # Old lines of an invoice that still exists = it was edited.
            foreach ($no in @($oldLines.Keys)) {
                if (-not $live.ContainsKey($no)) { continue }
                $old = @($oldLines[$no].Values)
                $oldNet = [long]0; foreach ($l in $old) { $oldNet += $l.amount_dirhams }
                $history.Add(@{
                    branch = $branch.Name; year = $year.Name; kind = $src.Kind; no = $no; source = 'old_lines'
                    items = $old; net_dirhams = $oldNet
                })
            }
        }
    }
    @{ salesmen = @($salesmen.Values); invoices = $invoices.ToArray(); history = $history.ToArray() }
}

function To-Date([string]$yyyymmdd) {
    if ($yyyymmdd -match '^\d{8}$') { $yyyymmdd.Insert(6, '-').Insert(4, '-') } else { $null }
}

function To-Signed([string]$value) {
    $v = [decimal]0
    [void][decimal]::TryParse($value, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$v)
    $v
}

# Each labelled piece's balance worked out from Amarsoft's movement log (trn_stockdB): tagging (TSF) and
# receipts from another branch (SRC) and sale returns (SRT) bring the piece in, sales (RSL) and transfers
# out (STB) take it away; deleted documents do not count. Amarsoft's stored balance (stk4wd.GRCLSQTY) is
# often wrong: sold pieces still in stock, transfers left at the old branch, pieces at 0 that nothing took out.
# 'touched' = pieces with a movement (live or deleted) since $sinceKey, so recent runs resend them.
function Read-Moves([string]$yearPath, [string]$sinceKey) {
    $moves = @{}; $touched = @{}
    $path = Join-Path $yearPath 'trn_stockdB.DBF'
    if (-not (Test-Path $path)) { return $null }
    foreach ($m in Read-Dbf $path @('ITEMSUB', 'TRNTYPE', 'TRNNO', 'TRNDATE', 'PCS', 'GROSSQTY')) {
        if ($m.ITEMSUB -notmatch '^\d{6,}$') { continue }
        $x = $moves[$m.ITEMSUB]
        if (-not $x) { $x = @{ pcs = [decimal]0; grams = [decimal]0; type = $null; no = $null; date = '' }; $moves[$m.ITEMSUB] = $x }
        $x.pcs += To-Signed $m.PCS
        $x.grams += To-Signed $m.GROSSQTY
        if ($m.TRNDATE -ge $x.date) { $x.date = $m.TRNDATE; $x.type = $m.TRNTYPE; $x.no = $m.TRNNO }
        if ($sinceKey -and $m.TRNDATE -ge $sinceKey) { $touched[$m.ITEMSUB] = $true }
    }
    if ($sinceKey) {
        foreach ($m in Read-Dbf $path @('ITEMSUB', 'TRNDATE') -Deleted) {
            if ($m.TRNDATE -ge $sinceKey -and $m.ITEMSUB -match '^\d{6,}$') { $touched[$m.ITEMSUB] = $true }
        }
    }
    @{ moves = $moves; touched = $touched }
}

# Tagged-piece stock (stk4wd) and the customer list (guest) from the branch's current year folder.
# $sinceKey limits stock to pieces received or sold since then; '' sends every piece.
function Read-Master($branch, [string]$sinceKey) {
    $year = Get-ChildItem $branch.FullName -Directory | Where-Object Name -match '^\d{4}$' | Sort-Object Name | Select-Object -Last 1
    $types = @{}; $suppliers = @{}
    $typeFile = Join-Path $year.FullName 'mst_type.dbf'
    if (Test-Path $typeFile) { foreach ($t in Read-Dbf $typeFile @('TYPE', 'DESC')) { $types[$t.TYPE] = ($t.DESC -replace '\s+', ' ').Trim() } }
    $accFile = Join-Path $year.FullName 'act4w.DBF'
    if (Test-Path $accFile) { foreach ($a in Read-Dbf $accFile @('ACCODE', 'ACCDESC')) { $suppliers[$a.ACCODE] = $a.ACCDESC } }

    $stock = New-Object System.Collections.Generic.List[object]
    $stkFile = Join-Path $year.FullName 'stk4wd.dbf'
    $mv = Read-Moves $year.FullName $sinceKey
    if (Test-Path $stkFile) {
        foreach ($s in Read-Dbf $stkFile @('ITEMCODE', 'ITEMSUB', 'CARAT', 'TYPE', 'SUPPCODE', 'M_LAST', 'SALPR1', 'LASTPDATE',
                                           'LASTSDATE', 'GRTINQTY', 'PUTINQTY', 'GRCLSQTY', 'PUCLSQTY', 'M_TINVAL', 'SPURITY', 'GROPNQTY')) {
            if ($s.ITEMSUB -notmatch '^\d{6,}$') { continue }   # only labelled pieces, not bulk gold
            if ($sinceKey -and $s.LASTPDATE -lt $sinceKey -and $s.LASTSDATE -lt $sinceKey -and -not ($mv -and $mv.touched[$s.ITEMSUB])) { continue }
            $grams = if ($s.GRCLSQTY) { [decimal]$s.GRCLSQTY } else { 0 }
            # Balance from the movement log, plus the year's opening balance (pieces carried over from last year).
            $m = if ($mv) { $mv.moves[$s.ITEMSUB] } else { $null }
            $opening = To-Signed $s.GROPNQTY
            $mvPcs = if ($mv) { $(if ($m) { $m.pcs } else { [decimal]0 }) + $(if ($opening -gt 0) { 1 } else { 0 }) } else { $null }
            $mvGrams = if ($mv) { $(if ($m) { $m.grams } else { [decimal]0 }) + $opening } else { $null }
            $stock.Add(@{
                tag              = $s.ITEMSUB
                item_code        = $s.ITEMCODE
                type_code        = $s.TYPE
                type_name        = $types[$s.TYPE]
                karat            = $s.CARAT
                purity           = To-Num $s.SPURITY
                grams_in         = To-Num $s.GRTINQTY
                pure_grams_in    = To-Num $s.PUTINQTY
                grams            = [math]::Max([decimal]0, $grams)
                pure_grams       = if ($grams -gt 0) { To-Num $s.PUCLSQTY } else { 0 }
                in_stock         = ($grams -gt 0)
                making_cost_rate = To-Num $s.M_LAST
                making_sale_rate = To-Num $s.SALPR1
                cost_dirhams     = To-Dirhams $s.M_TINVAL
                supplier_code    = $s.SUPPCODE
                supplier_name    = $suppliers[$s.SUPPCODE]
                received_on      = To-Date $s.LASTPDATE
                sold_on          = To-Date $s.LASTSDATE
                mv_pcs           = $mvPcs
                mv_grams         = $mvGrams
                mv_last_type     = if ($m) { $m.type } else { $null }
                mv_last_no       = if ($m) { $m.no } else { $null }
                mv_last_on       = if ($m) { To-Date $m.date } else { $null }
            })
        }
    }

    $customers = New-Object System.Collections.Generic.List[object]
    $guestFile = Join-Path $year.FullName 'guest.DBF'
    if (Test-Path $guestFile) {
        foreach ($g in Read-Dbf $guestFile @('GUSCODE', 'GUSDESCP', 'PHONENO', 'TEL1', 'TEL2', 'CITY', 'AREA', 'ADDR1', 'DOB',
                                             'GENDER', 'OPENDATE', 'L_SALNO', 'L_SALDATE', 'L_SALVAL', 'T_SALVAL', 'EIDNO', 'NATION')) {
            if (-not $g.GUSCODE) { continue }
            $phone = @($g.PHONENO, $g.TEL1, $g.TEL2) | Where-Object { $_ } | Select-Object -First 1
            $customers.Add(@{
                code  = $g.GUSCODE
                name  = ($g.GUSDESCP -replace '\s+', ' ')
                phone = $phone
                data  = @{
                    phones          = @(@($g.PHONENO, $g.TEL1, $g.TEL2) | Where-Object { $_ } | Select-Object -Unique)
                    city            = $g.CITY
                    area            = $g.AREA
                    address         = $g.ADDR1
                    dob             = To-Date $g.DOB
                    gender          = $g.GENDER
                    id_no           = $g.EIDNO
                    nation          = $g.NATION
                    opened          = To-Date $g.OPENDATE
                    last_sale_no    = $g.L_SALNO
                    last_sale_on    = To-Date $g.L_SALDATE
                    last_sale_dirhams  = To-Dirhams $g.L_SALVAL
                    total_sales_dirhams = To-Dirhams $g.T_SALVAL
                }
            })
        }
    }
    # Invoice/document log: added, edited, printed, deleted, with time, user and computer (last 3 days).
    $events = New-Object System.Collections.Generic.List[object]
    $logFile = Join-Path $year.FullName 'mst_doclog.DBF'
    $logSince = if ($Full) { '2000-01-01T00:00:00' } else { (Get-Date).AddDays(-3).ToString('yyyy-MM-ddTHH:mm:ss') }
    if (Test-Path $logFile) {
        foreach ($e in Read-Dbf $logFile @('TRNTYPE', 'TRNNO', 'TRNDATE', 'SYS_DATE', 'DOCSTATUS', 'FULLNAME', 'NETMACID', 'LOCALIP')) {
            if (-not $e.SYS_DATE -or $e.SYS_DATE -lt $logSince -or -not $e.TRNNO) { continue }
            $events.Add(@{
                branch  = $branch.Name
                type    = $e.TRNTYPE
                no      = $e.TRNNO
                date    = To-Date $e.TRNDATE
                status  = $e.DOCSTATUS
                at      = $e.SYS_DATE
                user    = $e.FULLNAME
                machine = $e.NETMACID
                ip      = $e.LOCALIP
            })
        }
    }
    @{ stock = $stock.ToArray(); customers = $customers.ToArray(); doc_events = $events.ToArray() }
}

function Send([hashtable]$payload, [string]$name) {
    $json = ConvertTo-Json -InputObject $payload -Depth 6 -Compress
    if ($DryRun) {
        $out = Join-Path $Home_ "payload-$name.json"
        [IO.File]::WriteAllText($out, $json, [Text.Encoding]::UTF8)
        return @{ dry_run = $out }
    }
    Invoke-RestMethod -Uri $Endpoint -Method Post -TimeoutSec 120 `
        -Headers @{ 'x-sync-key' = $key } -ContentType 'application/json; charset=utf-8' `
        -Body ([Text.Encoding]::UTF8.GetBytes($json))
}

# Every line of the branch's movement log (trn_stockdB), deleted lines included, mirrored into amarsoft_movements
# so a piece's whole story (tagged, transferred, sold, returned, deleted) can be traced with SQL away from this server.
# Only lines that are new or changed since the last successful send go out; the state is kept per branch and year
# in mv-state-<branch>-<year>.txt (one signature per record). No state, -Full, or a file that shrank (packed): resend all.
function Sync-Movements($branch) {
    $year = Get-ChildItem $branch.FullName -Directory | Where-Object Name -match '^\d{4}$' | Sort-Object Name | Select-Object -Last 1
    if (-not $year) { return $null }
    $path = Join-Path $year.FullName 'trn_stockdB.DBF'
    if (-not (Test-Path $path)) { return $null }
    $stateFile = Join-Path $Home_ "mv-state-$($branch.Name)-$($year.Name).txt"
    $old = if ((Test-Path $stateFile) -and -not $Full) { [IO.File]::ReadAllLines($stateFile) } else { @() }

    $want = @('TRNTYPE', 'TRNNO', 'TRNDATE', 'ITEMSUB', 'ITEMCODE', 'CARAT', 'PCS', 'GROSSQTY', 'PUREQTY', 'MD_RATE', 'AMOUNT')
    $sigs = New-Object System.Collections.Generic.List[string]
    $rows = New-Object System.Collections.Generic.List[object]
    $fs = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite')
    try {
        $br = New-Object IO.BinaryReader($fs)
        $head = $br.ReadBytes(32)
        $count = [BitConverter]::ToUInt32($head, 4); $headLen = [BitConverter]::ToUInt16($head, 8); $recLen = [BitConverter]::ToUInt16($head, 10)
        $f = @{}; $offset = 1
        while ($true) {
            $d = $br.ReadBytes(32)
            if ($d.Length -lt 32 -or $d[0] -eq 0x0D) { break }
            $name = [Text.Encoding]::ASCII.GetString($d, 0, 11).Trim([char]0)
            if ($want -contains $name) { $f[$name] = @($offset, [int]$d[16]) }
            $offset += $d[16]
        }
        $fs.Position = $headLen
        $reset = ($old.Count -eq 0) -or ($count -lt $old.Count)
        for ($i = 0; $i -lt $count; $i++) {
            $rec = $br.ReadBytes($recLen)
            if ($rec.Length -lt $recLen) { $count = $i; break }
            $v = @{}
            foreach ($k in $f.Keys) { $v[$k] = $arabic.GetString($rec, $f[$k][0], $f[$k][1]).Trim() }
            $del = ($rec[0] -eq 0x2A)
            $sig = '{0}|{1}|{2}|{3}|{4}|{5}|{6}|{7}' -f [int]$del, $v.TRNTYPE, $v.TRNNO, $v.TRNDATE, $v.ITEMSUB, $v.GROSSQTY, $v.PCS, $v.AMOUNT
            $sigs.Add($sig)
            if ($reset -or $i -ge $old.Count -or $old[$i] -ne $sig) {
                $rows.Add(@{ r = $i; d = $del; t = $v.TRNTYPE; n = $v.TRNNO; dt = (To-Date $v.TRNDATE); tag = $v.ITEMSUB; ic = $v.ITEMCODE
                             c = $v.CARAT; pcs = $v.PCS; g = $v.GROSSQTY; pg = $v.PUREQTY; mr = $v.MD_RATE; a = $v.AMOUNT })
            }
        }
    } finally { $fs.Close() }

    $sent = 0; $first = $true
    for ($s = 0; $s -lt [math]::Max(1, $rows.Count); $s += 3000) {
        $chunk = if ($rows.Count) { $rows.GetRange($s, [math]::Min(3000, $rows.Count - $s)).ToArray() } else { @() }
        if (-not $chunk.Count -and $old.Count -eq $count) { break }   # nothing new and nothing removed
        $res = Send @{ kind = 'movements'; branch = $branch.Name; year = $year.Name; count = $count; reset = ($reset -and $first); rows = $chunk } "$($branch.Name)-movements"
        $first = $false; $sent += $chunk.Count
    }
    if (-not $DryRun) { [IO.File]::WriteAllLines($stateFile, $sigs) }
    @{ count = $count; sent = $sent; reset = $reset }
}

# Record count and size of a .dbf, read through an open handle (the directory entry lags while Amarsoft has it open).
function Dbf-Count([string]$Path) {
    if (-not (Test-Path $Path)) { return '-' }
    $fs = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
    try { $h = New-Object byte[] 8; [void]$fs.Read($h, 0, 8); '{0}/{1}' -f [BitConverter]::ToUInt32($h, 4), $fs.Length } finally { $fs.Close() }
}

# Changes when a branch saves, edits or returns an invoice: an edit writes new detail lines, so the counts move too.
# Deletions only flip a flag inside the file; the 5-minute run picks those up.
function Branch-Signature($branch) {
    $year = Get-ChildItem $branch.FullName -Directory | Where-Object Name -match '^\d{4}$' | Sort-Object Name | Select-Object -Last 1
    if (-not $year) { return '' }
    $parts = @($year.Name) + @('trn_rtsal.dbf', 'trn_rtsaldet.dbf', 'trn_rtsrt.dbf', 'trn_rtsrtdet.dbf' | ForEach-Object { Dbf-Count (Join-Path $year.FullName $_) })
    $parts -join ','
}

# Only one run at a time (a slow full backfill must not overlap the 5-minute task). The live watcher takes the same
# lock for its quick sends: a run that read the files just before a new invoice was saved, and posted after the
# watcher, would otherwise mark that invoice deleted.
$mutex = New-Object Threading.Mutex($false, 'Global\AmarsoftSalesSync')
function Take-Lock([int]$ms) { try { $mutex.WaitOne($ms) } catch [Threading.AbandonedMutexException] { $true } }

if ($Watch) {
    $key = (Get-Content (Join-Path $Home_ 'sync.key') -Raw).Trim()
    $seen = @{}; $pending = @{}
    Log 'Live watch started.'
    while ($true) {
        foreach ($branch in Get-ChildItem $Root -Directory | Where-Object Name -match '^\d{2}$') {
            try { $sig = Branch-Signature $branch } catch { continue }
            if ($seen.ContainsKey($branch.Name) -and $seen[$branch.Name] -ne $sig) { $pending[$branch.Name] = $branch }
            $seen[$branch.Name] = $sig
        }
        if ($pending.Count) {
            Start-Sleep -Seconds 2   # let Amarsoft finish writing the invoice lines
            if (Take-Lock 60000) {
                try {
                    $from = (Get-Date).Date.AddDays(-1)
                    foreach ($name in @($pending.Keys)) {
                        try {
                            $t = [Diagnostics.Stopwatch]::StartNew()
                            $data = Read-Branch $pending[$name] $from.ToString('yyyyMMdd')
                            $res = Send @{
                                window_from      = $from.ToString('yyyy-MM-dd')
                                branches_scanned = @($name)
                                salesmen         = $data.salesmen
                                invoices         = $data.invoices
                                history          = $data.history
                            } $name
                            Log ("Live {0}: sent {1}, changed {2}, marked deleted {3} ({4:n1}s)" -f `
                                $name, $res.invoices, $res.upserted, $res.marked_deleted, $t.Elapsed.TotalSeconds)
                            $pending.Remove($name)
                        } catch {
                            Log "Live ${name}: FAILED - $($_.Exception.Message)"
                        }
                    }
                } finally { $mutex.ReleaseMutex() }
            }
            if ($pending.Count) { Start-Sleep -Seconds 10 }   # failed or locked: try again shortly
        }
        Start-Sleep -Seconds 3
    }
}

if (-not (Take-Lock 30000)) { Log 'Previous run still going; skipping.'; return }
try {
    if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 2MB) { Move-Item $LogFile "$LogFile.old" -Force }

    $key = (Get-Content (Join-Path $Home_ 'sync.key') -Raw).Trim()
    $from = if ($Full) { [datetime]'2000-01-01' } else { (Get-Date).Date.AddDays(-$Days) }
    $fromKey = $from.ToString('yyyyMMdd')

    # Full stock list once an hour (catches weight edits and removed tags); otherwise only pieces
    # received or sold in the last 3 days.
    $stateFile = Join-Path $Home_ 'last-full-stock.txt'
    $lastFull = if (Test-Path $stateFile) { [datetime](Get-Content $stateFile -Raw).Trim() } else { [datetime]::MinValue }
    $fullStock = $Full -or ((Get-Date) - $lastFull).TotalMinutes -ge 60
    $sinceKey = if ($fullStock) { '' } else { (Get-Date).Date.AddDays(-3).ToString('yyyyMMdd') }
    $stockOk = $true

    foreach ($branch in Get-ChildItem $Root -Directory | Where-Object Name -match '^\d{2}$' | Sort-Object Name) {
        try {
            $t = [Diagnostics.Stopwatch]::StartNew()
            $data = Read-Branch $branch $fromKey
            $res = Send @{
                window_from      = $from.ToString('yyyy-MM-dd')
                branches_scanned = @($branch.Name)
                salesmen         = $data.salesmen
                invoices         = $data.invoices
                history          = $data.history
            } $branch.Name
            if ($DryRun) { Log "Branch $($branch.Name): $($data.invoices.Count) invoices, $($data.salesmen.Count) salesmen (dry run -> $($res.dry_run))" }
            else {
                Log ("Branch {0}: sent {1}, changed {2}, marked deleted {3}, salesmen changed {4} ({5:n1}s)" -f `
                    $branch.Name, $res.invoices, $res.upserted, $res.marked_deleted, $res.salesmen, $t.Elapsed.TotalSeconds)
            }
        } catch {
            Log "Branch $($branch.Name): FAILED - $($_.Exception.Message)"
        }

        try {
            $t = [Diagnostics.Stopwatch]::StartNew()
            $master = Read-Master $branch $sinceKey
            $res = Send @{ kind = 'master'; branch = $branch.Name; full = $fullStock; stock = $master.stock; customers = $master.customers; doc_events = $master.doc_events } "$($branch.Name)-master"
            if ($DryRun) { Log "Branch $($branch.Name): $($master.stock.Count) pieces, $($master.customers.Count) customers, $($master.doc_events.Count) log events (dry run -> $($res.dry_run))" }
            else {
                Log ("Branch {0}: stock sent {1} ({2}), changed {3}; customers {4}, changed {5}, new {6}, matched {7}; log new {8}, alerts {9}; app pieces updated {10} ({11:n1}s)" -f `
                    $branch.Name, $master.stock.Count, $(if ($fullStock) { 'full' } else { 'recent' }), $res.stock_changed,
                    $master.customers.Count, $res.customers_changed, $res.customers_created, $res.customers_matched,
                    $res.doc_events_new, $res.alerts, $res.products_matched, $t.Elapsed.TotalSeconds)
            }
        } catch {
            $stockOk = $false
            Log "Branch $($branch.Name) stock/customers: FAILED - $($_.Exception.Message)"
        }

        try {
            $t = [Diagnostics.Stopwatch]::StartNew()
            $mvRes = Sync-Movements $branch
            if ($mvRes -and ($mvRes.sent -or $mvRes.reset)) {
                Log ("Branch {0}: movement lines {1}, sent {2}{3} ({4:n1}s)" -f $branch.Name, $mvRes.count, $mvRes.sent, $(if ($mvRes.reset) { ' (full)' } else { '' }), $t.Elapsed.TotalSeconds)
            }
        } catch {
            Log "Branch $($branch.Name) movements: FAILED - $($_.Exception.Message)"
        }
    }
    if ($fullStock -and $stockOk -and -not $DryRun) { Set-Content -Path $stateFile -Value (Get-Date).ToString('o') }
} finally { $mutex.ReleaseMutex() }
