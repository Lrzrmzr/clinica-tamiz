import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/layout';

/** Flechas de orden (sustituto accesible de arrastrar). */
export function ReorderButtons({
  index,
  total,
  onMove,
  disabled,
}: {
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
}) {
  return (
    <span className="flex">
      <Button
        size="sm"
        variant="ghost"
        icon="up"
        aria-label="Subir"
        disabled={disabled || index === 0}
        onClick={() => onMove(index, index - 1)}
      />
      <Button
        size="sm"
        variant="ghost"
        icon="down"
        aria-label="Bajar"
        disabled={disabled || index === total - 1}
        onClick={() => onMove(index, index + 1)}
      />
    </span>
  );
}

export function EstadoBadges({
  active,
  soloHistorico,
  sistema,
}: {
  active: boolean;
  soloHistorico?: boolean;
  sistema?: boolean;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {!active && <Badge tone="red">Inactivo</Badge>}
      {soloHistorico && <Badge tone="amber">Solo histórico</Badge>}
      {sistema && <Badge tone="brand">Sistema</Badge>}
    </span>
  );
}
