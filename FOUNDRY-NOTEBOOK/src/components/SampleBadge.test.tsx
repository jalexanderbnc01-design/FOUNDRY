import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SampleBadge } from "./SampleBadge";
import { SAMPLE_TOOLTIP } from "@/lib/sampleContent";

describe("SampleBadge", () => {
  it("shows the visible label Sample", () => {
    render(<SampleBadge />);
    expect(screen.getByTestId("sample-badge")).toHaveTextContent(/^Sample/);
  });

  it("gives screen readers the full explanation", () => {
    render(<SampleBadge />);
    expect(screen.getByText(SAMPLE_TOOLTIP, { exact: false })).toBeInTheDocument();
  });

  it("shows the same explanation as a tooltip on hover", () => {
    render(<SampleBadge />);
    expect(screen.getByTestId("sample-badge")).toHaveAttribute("title", "Example content — not part of your student records");
  });
});
