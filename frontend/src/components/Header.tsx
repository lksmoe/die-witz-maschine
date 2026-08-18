import { ResetIcon, RobotLogo } from "./Icons";

interface HeaderProps {
  round: number;
  onReset: () => void;
}

export function Header({ round, onReset }: HeaderProps) {
  return (
    <header className="app-header">
      <div className="brand-lockup">
        <RobotLogo />
        <h1>DIE WITZ-MASCHINE</h1>
      </div>
      <div className="round-label" aria-label={`Runde ${round}`}>
        Runde <strong>{String(round).padStart(2, "0")}</strong>
      </div>
      <button className="reset-button" type="button" onClick={onReset}>
        <ResetIcon />
        Neu starten
      </button>
    </header>
  );
}

