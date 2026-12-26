import type { CaptionStyle } from "../../shared/scene.ts";

interface CaptionStyleFieldsProps {
  value: CaptionStyle;
  onChange: (next: CaptionStyle) => void;
  idPrefix?: string;
  compact?: boolean;
}

export function CaptionStyleFields({ value, onChange, idPrefix = "caption", compact = false }: CaptionStyleFieldsProps) {
  const update = <K extends keyof CaptionStyle>(key: K, next: CaptionStyle[K]) => onChange({ ...value, [key]: next });
  return (
    <div className={`caption-style-fields ${compact ? "compact" : ""}`}>
      <label className="director-field" htmlFor={`${idPrefix}-font`}>
        <span>Caption font</span>
        <select id={`${idPrefix}-font`} value={value.fontFamily} onChange={(event) => update("fontFamily", event.target.value as CaptionStyle["fontFamily"])}>
          <option value="sans">Inter · clean sans</option>
          <option value="serif">Georgia · editorial serif</option>
          <option value="mono">Mono · technical</option>
        </select>
      </label>
      <label className="director-field" htmlFor={`${idPrefix}-position`}>
        <span>Position</span>
        <select id={`${idPrefix}-position`} value={value.position} onChange={(event) => update("position", event.target.value as CaptionStyle["position"])}>
          <option value="bottom">Bottom</option>
          <option value="top">Top</option>
        </select>
      </label>
      <label className="director-field" htmlFor={`${idPrefix}-color`}>
        <span>Text color</span>
        <select id={`${idPrefix}-color`} value={value.color} onChange={(event) => update("color", event.target.value as CaptionStyle["color"])}>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <label className="director-field director-range-field" htmlFor={`${idPrefix}-scale`}>
        <span>Size <output>{Math.round(value.fontScale * 100)}%</output></span>
        <input id={`${idPrefix}-scale`} type="range" min={0.9} max={1.3} step={0.05} value={value.fontScale} onChange={(event) => update("fontScale", Number(event.target.value))} />
      </label>
      <label className="director-check-field">
        <input type="checkbox" checked={value.background} onChange={(event) => update("background", event.target.checked)} />
        <span><strong>Solid background</strong><small>Improves contrast over busy artwork</small></span>
      </label>
      <label className="director-check-field">
        <input type="checkbox" checked={value.highlight} onChange={(event) => update("highlight", event.target.checked)} />
        <span><strong>Word highlighting</strong><small>Highlights words deterministically during playback</small></span>
      </label>
    </div>
  );
}
