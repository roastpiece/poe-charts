<script lang="ts">
	import { REALM_LABELS, REALMS, type Realm } from '#lib/common/realm.ts';
	let { value, disabled, form, onchange }: {
		value: Realm; disabled: boolean; form?: string; onchange: (realm: Realm) => void;
	} = $props();
</script>

<label>
	<span class="sr-only">Realm</span>
	<select {form} name={form ? 'realm' : undefined} {value} {disabled}
		onchange={(event) => onchange(event.currentTarget.value as Realm)}>
		{#each REALMS as realm (realm)}<option value={realm} selected={value === realm}>{REALM_LABELS[realm]}</option>{/each}
	</select>
</label>

<style lang="scss">
	label { flex: none; }
</style>
