<script lang="ts">
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import { configureClient } from "@/lib/admin-client/settings";

let { onConnected }: { onConnected?: () => void } = $props();

let token = $state("");
let owner = $state("");
let repo = $state("");
let branch = $state("main");
let busy = $state(false);
let error = $state("");

async function submit(event: SubmitEvent) {
	event.preventDefault();
	if (busy) return;
	busy = true;
	error = "";
	try {
		const result = await configureClient({ token, owner, repo, branch });
		if (!result.success) {
			error = result.message;
			return;
		}
		onConnected?.();
	} finally {
		busy = false;
	}
}
</script>

<form class="client-setup card-base" onsubmit={submit}>
	<h1>{i18n(I18nKey.adminClientSetup)}</h1>
	<p class="hint">{i18n(I18nKey.adminClientSetupHint)}</p>

	<label class="field" for="client-setup-token">
		<span>{i18n(I18nKey.adminClientSetupToken)}</span>
		<input
			id="client-setup-token"
			class="ui-input"
			type="password"
			autocomplete="off"
			spellcheck="false"
			bind:value={token}
			required
		/>
	</label>

	<label class="field" for="client-setup-owner">
		<span>{i18n(I18nKey.adminClientSetupOwner)}</span>
		<input
			id="client-setup-owner"
			class="ui-input"
			type="text"
			autocomplete="off"
			spellcheck="false"
			bind:value={owner}
			required
		/>
	</label>

	<label class="field" for="client-setup-repo">
		<span>{i18n(I18nKey.adminClientSetupRepo)}</span>
		<input
			id="client-setup-repo"
			class="ui-input"
			type="text"
			autocomplete="off"
			spellcheck="false"
			bind:value={repo}
			required
		/>
	</label>

	<label class="field" for="client-setup-branch">
		<span>{i18n(I18nKey.adminClientSetupBranch)}</span>
		<input
			id="client-setup-branch"
			class="ui-input"
			type="text"
			autocomplete="off"
			spellcheck="false"
			bind:value={branch}
		/>
	</label>

	{#if error}
		<p class="error" role="alert">{error}</p>
	{/if}

	<button class="ui-btn ui-btn-primary submit" type="submit" disabled={busy}>
		{busy
			? i18n(I18nKey.adminClientSetupVerifying)
			: i18n(I18nKey.adminClientSetupSubmit)}
	</button>
</form>

<style>
	.client-setup {
		max-width: 28rem;
		margin: 10vh auto 0;
		padding: 1.75rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	h1 {
		margin: 0;
		font-size: var(--admin-fs-page-dense, 21px);
	}

	.hint {
		margin: 0;
		font-size: var(--admin-fs-meta, 12px);
		line-height: 1.6;
		color: var(--content-meta);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--content-meta);
	}

	.error {
		margin: 0;
		font-size: var(--admin-fs-meta, 12px);
		color: var(--destructive, #d33);
		overflow-wrap: anywhere;
	}

	.submit {
		align-self: flex-start;
	}
</style>
