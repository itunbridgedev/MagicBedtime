interface NarrativeTextProps {
  text: string;
}

export default function NarrativeText({ text }: NarrativeTextProps) {
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        padding: '1rem 1.5rem',
        background: 'rgba(0,0,0,0.5)',
        backdropFilter: 'blur(4px)',
      }}
    >
      <p
        className="font-body text-white text-center leading-relaxed"
        style={{ fontSize: 'clamp(0.85rem, 2.2vw, 1.15rem)', margin: 0 }}
      >
        {text}
      </p>
    </div>
  );
}
