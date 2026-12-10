// اختيار الشهر: سطر واحد باسم الشهر، الأسهم تجيب اللي قبل واللي بعد، والشبكة تتفتح بالضغط على الاسم.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MonthPicker from "@/components/MonthPicker";

describe("MonthPicker", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-09T10:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("سطر واحد باسم الشهر، والشبكة مسكّرة", () => {
    render(<MonthPicker value="m:2026-11" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /نوفمبر 2026/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "مارس" })).toBeNull();
  });

  it("الأسهم: اللي قبل واللي بعد، وما يفوتش الشهر هذا", () => {
    const onChange = vi.fn();
    const { rerender } = render(<MonthPicker value="m:2026-11" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("الشهر اللي قبل"));
    expect(onChange).toHaveBeenLastCalledWith("m:2026-10");
    fireEvent.click(screen.getByLabelText("الشهر اللي بعد"));
    expect(onChange).toHaveBeenLastCalledWith("m:2026-12");
    rerender(<MonthPicker value="m:2026-12" onChange={onChange} />);
    expect((screen.getByLabelText("الشهر اللي بعد") as HTMLButtonElement).disabled).toBe(true);
  });

  it("الضغط على الاسم يفتح الشبكة، واختيار شهر يسكّرها", () => {
    const onChange = vi.fn();
    render(<MonthPicker value="month" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /ديسمبر 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: "مارس" }));
    expect(onChange).toHaveBeenLastCalledWith("m:2026-03");
    expect(screen.queryByRole("button", { name: "مارس" })).toBeNull();
  });
});
