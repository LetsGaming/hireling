<script setup lang="ts">
import { RouterLink } from "vue-router";
import AdminScreen from "../AdminScreen.vue";
</script>

<template>
  <AdminScreen title="Hireling">
    <div class="actions">
      <RouterLink
        class="link"
        to="/admin"
      >
        Instance admin
      </RouterLink>
    </div>
  </AdminScreen>
</template>
