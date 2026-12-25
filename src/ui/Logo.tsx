/** The mark is one block cut in two and slid apart: a splice. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 3h13a3 3 0 0 1 3 3v9H7a3 3 0 0 1-3-3V3Z" fill="var(--cobalt)" />
      <path d="M12 17h13a3 3 0 0 1 3 3v9H15a3 3 0 0 1-3-3v-9Z" fill="var(--mango)" />
    </svg>
  );
}
export function Logo({ size = 28 }: { size?: number }) {
  return <span className="logo"><Mark size={size} /><span>suku</span></span>;
}
