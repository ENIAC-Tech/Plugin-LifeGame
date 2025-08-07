
<template>
  <v-container class="pt-8">
    <v-row>
      <v-col cols="6">
        <v-slider v-model="modelValue.data.cellSize" :label="$t('UI.CellSize')" hide-details min="1" max="10" step="1" thumb-label
         class="mx-2"></v-slider>
      </v-col>
      <v-col cols="6">
        <v-slider v-model="modelValue.data.aliveProbability" :label="$t('UI.AliveProbability')" hide-details thumb-label
          min="0" max="1" step="0.01" class="mx-2"></v-slider>
      </v-col>
      <v-col cols="6">
        <v-slider v-model="modelValue.data.refreshInterval" :label="$t('UI.RefreshInterval')" hide-details thumb-label
          min="100" max="1000" step="100" class="mx-2"></v-slider>
      </v-col>
      <v-col cols="6">
        <v-text-field v-model="modelValue.data.cellColor" :label="$t('UI.CellColor')" hide-details
          underlined class="mx-2"></v-text-field>
      </v-col>
    </v-row>
  </v-container>
</template>

<script>
export default {
  props: {
    modelValue: {
      type: Object,
      required: true,
    },
  },
  emits: ['update:modelValue'],
  data() {
    return {
    };
  },
  methods: {
  },
  mounted() {
    this.$fd.info("Hello from LifeGame Plugin");
  }
};
</script>

<style scoped></style>
