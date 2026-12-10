import { PALETTE_PRESETS } from '../utils/svgEngine';

interface AccentPalettePickerProps {
  value: string | null;
  onChange: (hex: string | null) => void;
  originalLabel?: string;
  fallbackHex?: string;
  ariaLabel?: string;
  customInputLabel?: string;
  wrap?: boolean;
}

export function AccentPalettePicker({
  value,
  onChange,
  originalLabel = 'Original',
  fallbackHex = '#BA68C8',
  ariaLabel = 'Accent color palette',
  customInputLabel = 'Custom accent color',
  wrap = false,
}: AccentPalettePickerProps) {
  return (
    <div
      className={`flex items-center gap-1.5 ${wrap ? 'flex-wrap' : ''}`}
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        aria-label="Use original scene colors"
        title="Original scene colors"
        onClick={() => onChange(null)}
        className={`px-2 h-6 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
          value === null
            ? 'bg-slate-900 text-white border-slate-900'
            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
        }`}
      >
        {originalLabel}
      </button>
      {PALETTE_PRESETS.map((preset) => {
        const selected =
          value !== null && value.toUpperCase() === preset.hex.toUpperCase();
        return (
          <button
            key={preset.id}
            type="button"
            aria-label={`Set palette to ${preset.name}`}
            title={preset.name}
            onClick={() => onChange(preset.hex)}
            className={`w-6 h-6 rounded-full transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              selected ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : 'hover:scale-105'
            }`}
            style={{ backgroundColor: preset.hex }}
          />
        );
      })}
      <label
        className="relative w-6 h-6 rounded-full border border-slate-300 overflow-hidden cursor-pointer flex items-center justify-center bg-white"
        title="Custom hex color"
      >
        <span className="sr-only">{customInputLabel}</span>
        <input
          type="color"
          aria-label={customInputLabel}
          value={value ?? fallbackHex}
          onChange={(e) => onChange(e.target.value)}
          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
        />
        <span
          className="w-3.5 h-3.5 rounded-full"
          style={{ backgroundColor: value ?? '#CBD5E1' }}
        />
      </label>
    </div>
  );
}
