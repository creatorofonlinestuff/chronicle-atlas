import { WarRoom } from './WarRoom';
import type { ComponentProps } from 'react';
import { Sheet, SheetContent } from './ui/sheet';

interface WarRoomSheetProps extends ComponentProps<typeof WarRoom> {
  open: boolean;
}

export function WarRoomSheet({ open, ...warRoom }: WarRoomSheetProps) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) warRoom.onClose(); }}>
      <SheetContent
        side="right"
        className="war-sheet dark-panel"
        kicker={`War Room & Oracle · ${warRoom.year}`}
        title="Reality Diff & Engines"
        description="Compare the branch against recorded history, inspect the engines and open the dispatch oracle."
      >
        <WarRoom {...warRoom} embedded />
      </SheetContent>
    </Sheet>
  );
}
