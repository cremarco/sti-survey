export default function ViewSwitch({ label, value, onChange, options, mobileProminence }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          className={`btn btn-sm min-h-10 ${value === key ? 'btn-primary' : key === mobileProminence
            ? 'btn-ghost max-md:border-indigo-400 max-md:bg-indigo-500/15 max-md:text-indigo-100'
            : 'btn-ghost'}`}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
