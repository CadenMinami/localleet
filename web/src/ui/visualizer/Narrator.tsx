// The duck at the top of the player, saying in a few words what the last step did
// ("n takes nums[1]"). The sentence sits in a live region that never leaves the page,
// so screen readers hear each new one. The white bubble drawn around it is a separate
// piece: when there's nothing to say, only the bubble hides (keeping its space), which
// leaves the live region alone. While the player loops on its own the region goes
// silent, so a screen reader isn't talked at forever.

/** `live` false turns the announcements off (the bubble stays in the page, just silent). */
export function Narrator({ say, live = true }: { say: string; live?: boolean }) {
  return (
    <div class="vz-narrator">
      <svg class="vz-duck" viewBox="0 0 48 48" aria-hidden="true">
        {/* Round yellow body with a darker rim, an orange beak, and one eye. */}
        <circle cx="22" cy="25" r="19" fill="#ffd43b" />
        <circle cx="22" cy="25" r="19" fill="none" stroke="#e0a800" stroke-width="2.5" />
        <ellipse cx="38" cy="28" rx="9" ry="5" fill="#ff9600" />
        <circle cx="26" cy="19" r="5.5" fill="#fff" />
        <circle cx="27.5" cy="19.5" r="2.8" fill="#1b2233" />
      </svg>
      <p class="vz-say" aria-live={live ? 'polite' : 'off'}>
        <span class={`vz-bubble${say ? '' : ' is-empty'}`}>{say}</span>
      </p>
    </div>
  );
}
