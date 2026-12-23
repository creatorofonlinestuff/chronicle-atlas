import { WarRoom } from './WarRoom';
import { useMemo, type ComponentProps } from 'react';
import { evaluateAllModels } from '../sim/modelIndex';
import { Sheet, SheetContent } from './ui/sheet';

interface WarRoomSheetProps extends Omit<ComponentProps<typeof WarRoom>, 'models'> {
  open: boolean;
}

export function WarRoomSheet({ open, ...warRoom }: WarRoomSheetProps) {
  const models = useMemo(
    () =>
      evaluateAllModels({
        scenario: warRoom.scenario,
        year: warRoom.year,
        sim: warRoom.sim,
        ghost: warRoom.ghostSim ?? warRoom.sim,
        path: warRoom.path,
        monsoon: warRoom.monsoon,
        dams: warRoom.dams,
        gauge: warRoom.gauge,
      }),
    [
      warRoom.scenario,
      warRoom.year,
      warRoom.sim,
      warRoom.ghostSim,
      warRoom.path,
      warRoom.monsoon,
      warRoom.dams,
      warRoom.gauge,
    ],
  );
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) warRoom.onClose(); }}>
      <SheetContent
        side="right"
        className="war-sheet dark-panel"
        kicker={`War Room & Oracle · ${warRoom.year}`}
        title="Reality Diff & Engines"
        description="Compare the branch against recorded history, inspect the engines and open the dispatch oracle."
      >
        <WarRoom {...warRoom} models={models} embedded />
      </SheetContent>
    </Sheet>
  );
}
