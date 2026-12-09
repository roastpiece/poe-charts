export function modal(dialog: HTMLDialogElement, options: () => { open: boolean; close: () => void }) {
	const cancel = (event: Event) => {
		event.preventDefault();
		options().close();
	};

	dialog.addEventListener('cancel', cancel);
	$effect(() => {
		if (options().open && !dialog.open) dialog.showModal();
		else if (!options().open && dialog.open) dialog.close();
	});

	return {
		destroy() {
			dialog.removeEventListener('cancel', cancel);
			if (dialog.open) dialog.close();
		}
	};
}
