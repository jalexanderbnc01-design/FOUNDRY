import { createContext, useContext, type ReactNode } from "react";
import type { KBFile, KBFolder } from "@/lib/knowledgeBase";

type KBContextValue = {
  files: KBFile[];
  folders: KBFolder[];
  openFileInViewer: (fileId: string) => void;
};

const KnowledgeBaseContext = createContext<KBContextValue>({
  files: [],
  folders: [],
  openFileInViewer: () => {},
});

export function KnowledgeBaseProvider({
  files,
  folders,
  openFileInViewer,
  children,
}: KBContextValue & { children: ReactNode }) {
  return (
    <KnowledgeBaseContext.Provider value={{ files, folders, openFileInViewer }}>
      {children}
    </KnowledgeBaseContext.Provider>
  );
}

export function useKnowledgeBaseContext() {
  return useContext(KnowledgeBaseContext);
}
