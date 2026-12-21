<script>
  // Banc de MeetingDrawer : deux panneaux factices à la place d'ActionsPanel
  // et de MeetingNotesPanel, comme App.svelte les passe par les slots.
  import MeetingDrawer from './MeetingDrawer.svelte';

  export let live = false;
  export let meeting = null;
</script>

<MeetingDrawer {live} {meeting}>
  <div slot="actions">Panneau des actions</div>
  <textarea slot="notes" aria-label="Notes factices"></textarea>
</MeetingDrawer>
