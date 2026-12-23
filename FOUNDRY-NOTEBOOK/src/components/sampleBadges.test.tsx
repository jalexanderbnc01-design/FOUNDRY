import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { KnowledgeBaseSidebar } from "./KnowledgeBaseSidebar";
import { StudioTab } from "./StudioTab";
import { createSeedKbState, type KBFile } from "@/lib/knowledgeBase";
import { defaultArtifacts, type StudioArtifact } from "@/lib/blocks";

describe("sidebar sample badges", () => {
  it("labels seeded Knowledge Base files and leaves a student file unlabelled", () => {
    const kb = createSeedKbState();
    const studentFile: KBFile = {
      ...kb.files[0]!,
      id: "student-file-1",
      name: "My_Study_Notes.txt",
      sample: undefined,
    };
    render(
      <KnowledgeBaseSidebar
        folders={kb.folders}
        files={[...kb.files, studentFile]}
        activeFolderId="kb-root"
        selectedFileId={null}
        expandedFolderIds={kb.expandedFolderIds}
        sidebarTab="folders"
        linkedSourceFileIds={new Set()}
        onSelectFolder={vi.fn()}
        onToggleExpandFolder={vi.fn()}
        onChangeTab={vi.fn()}
        onOpenFile={vi.fn()}
        onCreateFolder={vi.fn()}
        onRenameFolder={vi.fn()}
        onDeleteFolder={vi.fn()}
        onMoveFolder={vi.fn()}
        onUploadFiles={vi.fn()}
        onRenameFile={vi.fn()}
        onMoveFile={vi.fn()}
        onDeleteFile={vi.fn()}
        onToggleSourceFile={vi.fn()}
      />,
    );
    const seededRow = screen.getByTitle(/Orbital_Mechanics_Lecture_Notes\.pdf/);
    expect(within(seededRow).getByTestId("sample-badge")).toHaveTextContent(/^Sample/);
    const studentRow = screen.getByTitle(/My_Study_Notes\.txt/);
    expect(within(studentRow).queryByTestId("sample-badge")).toBeNull();
  });
});

describe("studio artifact sample badges", () => {
  it("labels built-in created artifacts and leaves a student artifact unlabelled", () => {
    const seeded = defaultArtifacts()[0] as StudioArtifact;
    const mine: StudioArtifact = { ...seeded, id: "student-artifact-1", title: "My slide deck", sample: undefined };
    render(
      <StudioTab
        artifacts={[seeded, mine]}
        onChangeArtifacts={vi.fn()}
        sources={[]}
        columns={[]}
        onInsertArtifact={vi.fn()}
      />,
    );
    const seededRow = screen.getByText(seeded.title).closest(".group") as HTMLElement;
    expect(within(seededRow).getByTestId("sample-badge")).toBeInTheDocument();
    const myRow = screen.getByText("My slide deck").closest(".group") as HTMLElement;
    expect(within(myRow).queryByTestId("sample-badge")).toBeNull();
  });
});
