<template>
  <section
    class="dock"
    aria-label="Actions"
  >
    <div class="dock-status">
      <slot name="status" />
    </div>
    <div
      v-if="$slots.default"
      class="dock-action"
    >
      <slot />
    </div>
  </section>
</template>

<style>
.dock {
  --dock-gap: 10px;
  --dock-pad: 10px;
  display: flex;
  flex-direction: column;
  gap: var(--dock-gap);
  padding: var(--dock-pad) var(--space-4);
  background: var(--paper-raised);
  border-top: 1px solid var(--rule);
}
.dock-status {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 3rem;
}
.dock-action {
  display: grid;
  min-height: 3.25rem;
}
/* A short phone has to fit every pool above the dock. */
@media (max-height: 60em) and (min-width: 20em) {
  .dock {
    --dock-gap: var(--space-1);
    --dock-pad: 6px;
  }
  .dock-action,
  .dock-action > .btn {
    min-height: 3rem;
  }
}
/*
 * With nothing to say, the band shows only behind the action. Only paint changes, so that a
 * message arriving moves nothing.
 */
.dock:has(.strip.empty) {
  background: transparent;
  border-top-color: transparent;
}
.dock:has(.strip.empty) .dock-action {
  margin: calc(-1 * var(--dock-gap)) calc(-1 * var(--space-4)) calc(-1 * var(--dock-pad));
  padding: var(--dock-gap) var(--space-4) var(--dock-pad);
  background: var(--paper-raised);
  box-shadow: 0 -1px 0 var(--rule);
}
.dock-note {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--soot);
}
</style>
