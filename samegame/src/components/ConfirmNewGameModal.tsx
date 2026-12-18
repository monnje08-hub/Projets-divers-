interface ConfirmNewGameModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmNewGameModal({
  onConfirm,
  onCancel,
}: ConfirmNewGameModalProps) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-new-title"
      onClick={onCancel}
    >
      <div
        className="modal-dialog is-compact"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="confirm-new-title" className="modal-title">
            Nouvelle partie ?
          </h2>
        </div>

        <div className="modal-body">
          <p className="confirm-text">
            Une partie est actuellement en cours. Voulez-vous abandonner cette
            grille et démarrer une nouvelle partie ?
          </p>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="tactile-btn"
            style={{ width: 'auto', minWidth: 90, minHeight: 34 }}
            onClick={onCancel}
          >
            Annuler
          </button>
          <button
            id="btn-confirm-new-game"
            type="button"
            className="tactile-btn is-primary"
            style={{ width: 'auto', minWidth: 112, minHeight: 34 }}
            onClick={onConfirm}
          >
            Nouvelle partie
          </button>
        </div>
      </div>
    </div>
  );
}
