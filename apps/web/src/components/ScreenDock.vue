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
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px var(--space-4);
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
@media (max-height: 44em) and (min-width: 20em) {
  .dock {
    gap: var(--space-1);
    padding-block: 6px;
  }
  .dock-action,
  .dock-action > .btn {
    min-height: 3rem;
  }
}
.dock-note {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--soot);
}
</style>
