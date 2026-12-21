<script>
  // Hôte de test : un repli avec un champ dedans (un slot ne se passe pas à render()).
  import AdvancedFold from './AdvancedFold.svelte';
</script>

<AdvancedFold label="Réglages avancés" detail="rythme">
  <input aria-label="Profondeur" />
</AdvancedFold>
