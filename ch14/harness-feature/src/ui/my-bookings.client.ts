for (const button of document.querySelectorAll<HTMLButtonElement>('[data-confirm-dialog]')) {
  button.addEventListener('click', () => {
    const dialog = document.getElementById(button.dataset.confirmDialog ?? '');
    if (dialog instanceof HTMLDialogElement) dialog.showModal();
  });
}
