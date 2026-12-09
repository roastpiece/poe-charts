<script lang="ts">
	import { appVersion } from '#lib/version.ts';
</script>

<p class="version">{appVersion}</p>

<style lang="scss">
	.version {
		margin: 0;
		color: var(--muted);
		font-size: 0.68rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		font-variant-numeric: tabular-nums;
	}
</style>
