/** The RECON AI mark: a small dependency map with one file flagged. */
export function ReconMark({ className = "" }: { className?: string }) {
  return (
    <img
      src="/favicon.svg"
      alt="RECON AI"
      className={`select-none object-contain ${className}`}
      draggable={false}
      width={64}
      height={64}
    />
  );
}
