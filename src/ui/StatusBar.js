/**
 * StatusBar shows pet stats in a dedicated Electron window.
 *
 * Keeping this panel as a real window lets the OS move it across displays,
 * instead of trying to drag a DOM overlay inside the transparent pet window.
 */
class StatusBar {
  constructor(deps = {}) {
    this.electronAPI = deps?.electronAPI ?? null;
    this.visible = false;
    this._lastSnapshotJson = null;

    this._getElectronAPI()?.onStatusWindowClosed?.(() => {
      this.visible = false;
      this._lastSnapshotJson = null;
    });
  }

  _getElectronAPI() {
    return this.electronAPI ?? (typeof window !== 'undefined' ? window.electronAPI : null);
  }

  createSnapshot(petA, petB) {
    return {
      pets: [petA, petB].map((pet) => ({
        id: pet.id,
        name: pet.name,
        nickname: pet.nickname,
        emoji: pet.emoji,
        image: pet.image,
        stats: {
          affection: Math.round(pet.stats.affection),
          hunger: Math.round(pet.stats.hunger),
          qi: Math.round(pet.stats.qi),
          mood: Math.round(pet.stats.mood),
        },
      })),
    };
  }

  show(petA, petB) {
    this.visible = true;
    const snapshot = this.createSnapshot(petA, petB);
    this._lastSnapshotJson = JSON.stringify(snapshot);
    this._getElectronAPI()?.showStatusWindow?.(snapshot);
  }

  hide() {
    this.visible = false;
    this._lastSnapshotJson = null;
    this._getElectronAPI()?.hideStatusWindow?.();
  }

  toggle(petA, petB) {
    if (this.visible) {
      this.hide();
    } else {
      this.show(petA, petB);
    }
  }

  update(petA, petB) {
    if (!this.visible) return;
    const snapshot = this.createSnapshot(petA, petB);
    const json = JSON.stringify(snapshot);
    if (json === this._lastSnapshotJson) {
      return;
    }
    this._lastSnapshotJson = json;
    this._getElectronAPI()?.updateStatusWindow?.(snapshot);
  }
}

if (typeof module !== 'undefined') {
  module.exports = { StatusBar };
}
