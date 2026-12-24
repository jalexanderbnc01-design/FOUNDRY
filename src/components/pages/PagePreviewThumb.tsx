import React, { useMemo } from "react";
import { LayoutGrid } from "lucide-react";
import { BoardElement } from "../../types";
import { renderBoardThumbnailSvg } from "../../server/persistence/boardThumbnail";

interface PagePreviewThumbProps {
  elements: BoardElement[];
  pageName: string;
  theme: "dark" | "light";
  width?: number;
  height?: number;
  className?: string;
}

/**
 * Pure SVG page preview generated from actual page elements using the same
 * safe renderer as the Workspace Preview Gallery. No hidden canvas instances.
 */
export const PagePreviewThumb: React.FC<PagePreviewThumbProps> = ({
  elements,
  pageName,
  theme,
  width = 240,
  height = 150,
  className = "",
}) => {
  const rendered = useMemo(() => {
    if (!elements || elements.length === 0) {
      return { isEmpty: true, dataUri: "" };
    }
    const { svg, isEmpty } = renderBoardThumbnailSvg(elements, { width, height, theme });
    if (isEmpty) {
      return { isEmpty: true, dataUri: "" };
    }
    return {
      isEmpty: false,
      dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    };
  }, [elements, width, height, theme]);

  if (rendered.isEmpty) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center gap-1 text-[var(--su-text-muted)] select-none ${
          theme === "light" ? "bg-[#eef1f5]" : "bg-[#12151a]"
        } ${className}`}
        aria-label={`${pageName} is empty`}
      >
        <LayoutGrid size={16} strokeWidth={1.5} className="opacity-55" aria-hidden="true" />
        <span className="text-[10.5px] font-medium tracking-wide">Empty page</span>
      </div>
    );
  }

  return (
    <img
      src={rendered.dataUri}
      alt={`Preview of ${pageName}`}
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      className={`w-full h-full object-cover select-none ${className}`}
    />
  );
};
