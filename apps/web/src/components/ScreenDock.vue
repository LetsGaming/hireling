<template>
  <div class="dock">
    <div class="dock-status">
      <slot name="status" />
    </div>
    <div
      v-if="$slots.default"
      class="dock-action"
    >
      <slot />
    </div>
  </div>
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
.dock-note {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--soot);
}
</style>
