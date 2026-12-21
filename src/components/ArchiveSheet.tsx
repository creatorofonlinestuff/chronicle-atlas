import type { Metrics, Scenario } from '../data/types';
import type { ArchivalSource } from '../data/sources';
import type { DiplomacyResult } from '../sim/diplomacy';
import type { ChronicleNote } from '../lib/notes';
import type { GazetteerHub } from '../lib/topicStudio';
import { FileText, Globe2, NotebookPen, ScrollText } from 'lucide-react';
import { FileAnalyzer } from './FileAnalyzer';
import { NotesDrawer } from './NotesDrawer';
import { SourceDrawer } from './SourceDrawer';
import { TopicStudio } from './TopicStudio';
import { Sheet, SheetContent } from './ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

export type ArchiveTab = 'files' | 'notes' | 'topics' | 'sources';

interface ArchiveSheetProps {
  open: boolean;
  tab: ArchiveTab;
  onTab: (tab: ArchiveTab) => void;
  onClose: () => void;
  scenario: Scenario;
  year: number;
  branchKey: string;
  notes: ChronicleNote[];
  metrics: Metrics;
  recorded?: Metrics;
  diplomacy: DiplomacyResult;
  gazetteer: GazetteerHub[];
  saved: Scenario[];
  onSaveScenario: (scenario: Scenario) => void;
  onDeleteScenario: (id: string) => void;
  onAddNote: (draft: { text: string; hubId?: string }) => void;
  onDeleteNote: (id: string) => void;
  onFuseIntel?: (source: ArchivalSource) => void;
}

export function ArchiveSheet(props: ArchiveSheetProps) {
  return (
    <Sheet open={props.open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      <SheetContent
        side="right"
        className="archive-sheet dark-panel"
        kicker={`The Archive · ${props.year}`}
        title="Analytical Studios"
        description="Read a source, file a note, or synthesize a world. Nothing leaves this browser."
      >
        <Tabs value={props.tab} onValueChange={(value) => props.onTab(value as ArchiveTab)} className="archive-tabs">
          <TabsList aria-label="Archive studios">
            <TabsTrigger value="files">
              <FileText size={12} strokeWidth={1.7} aria-hidden /> Files
            </TabsTrigger>
            <TabsTrigger value="notes">
              <NotebookPen size={12} strokeWidth={1.7} aria-hidden /> Notes
            </TabsTrigger>
            <TabsTrigger value="topics">
              <Globe2 size={12} strokeWidth={1.7} aria-hidden /> Topics
            </TabsTrigger>
            <TabsTrigger value="sources">
              <ScrollText size={12} strokeWidth={1.7} aria-hidden /> Sources
            </TabsTrigger>
          </TabsList>
          <TabsContent value="files">
            <FileAnalyzer
              embedded
              scenario={props.scenario}
              onSaveScenario={props.onSaveScenario}
              onClose={props.onClose}
            />
          </TabsContent>
          <TabsContent value="notes">
            <NotesDrawer
              embedded
              scenario={props.scenario}
              year={props.year}
              branchKey={props.branchKey}
              notes={props.notes}
              metrics={props.metrics}
              recorded={props.recorded}
              diplomacy={props.diplomacy}
              onAdd={props.onAddNote}
              onDelete={props.onDeleteNote}
              onClose={props.onClose}
            />
          </TabsContent>
          <TabsContent value="topics">
            <TopicStudio
              embedded
              gazetteer={props.gazetteer}
              saved={props.saved}
              onSave={props.onSaveScenario}
              onDelete={props.onDeleteScenario}
              onClose={props.onClose}
            />
          </TabsContent>
          <TabsContent value="sources">
            <SourceDrawer
              embedded
              scenario={props.scenario}
              year={props.year}
              branchKey={props.branchKey}
              metrics={props.metrics}
              recorded={props.recorded}
              onFuseIntel={props.onFuseIntel}
              onClose={props.onClose}
            />
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
