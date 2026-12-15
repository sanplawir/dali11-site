(() => {
  const yearEl = document.querySelector('#year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // Interactive Hero Counter Tool Preview tabs (scoped strictly to #counter-preview)
  const previewRoot = document.querySelector('#counter-preview');
  if (previewRoot) {
    const tabs = Array.from(previewRoot.querySelectorAll('[role="tab"]'));
    const panels = Array.from(previewRoot.querySelectorAll('[role="tabpanel"]'));

    function activatePreviewTab(tab) {
      const targetId = tab.getAttribute('aria-controls');
      tabs.forEach((btn) => {
        const selected = btn === tab;
        btn.classList.toggle('is-active', selected);
        btn.setAttribute('aria-selected', String(selected));
        btn.setAttribute('tabindex', selected ? '0' : '-1');
      });
      panels.forEach((panel) => {
        const match = panel.id === targetId;
        panel.classList.toggle('is-active', match);
        panel.hidden = !match;
      });
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => activatePreviewTab(tab));
      tab.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          const dir = event.key === 'ArrowRight' ? 1 : -1;
          const next = tabs[(index + dir + tabs.length) % tabs.length];
          activatePreviewTab(next);
          next.focus();
        }
      });
    });
  }

  // Interactive Aisle 01-06 filter pills
  const filterButtons = Array.from(document.querySelectorAll('.filter-pill'));
  const aisleCards = Array.from(document.querySelectorAll('.aisle-card'));

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter || 'all';
      filterButtons.forEach((item) => {
        const active = item === btn;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      aisleCards.forEach((card) => {
        const visible = filter === 'all' || card.dataset.aisle === filter;
        card.hidden = !visible;
      });
    });
  });

  // Launch any Aisle 01-06 into the Live Workbench with smooth scroll
  const workbenchEl = document.querySelector('#workbench');
  const wbTabs = Array.from(document.querySelectorAll('.wb-tab[data-wb-aisle]'));
  const wbPanels = Array.from(document.querySelectorAll('.wb-panel[role="tabpanel"]'));

  function activateWorkbenchAisle(aisleCode, focusTab) {
    const targetTab = wbTabs.find((t) => t.dataset.wbAisle === aisleCode);
    if (!targetTab) return;
    const targetPanelId = targetTab.getAttribute('aria-controls');

    wbTabs.forEach((btn) => {
      const selected = btn === targetTab;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
      btn.setAttribute('tabindex', selected ? '0' : '-1');
    });
    wbPanels.forEach((panel) => {
      const match = panel.id === targetPanelId;
      panel.classList.toggle('is-active', match);
      panel.hidden = !match;
    });

    if (focusTab) {
      targetTab.focus({ preventScroll: true });
    }
    window.dispatchEvent(new CustomEvent('dali:aisle-activated', { detail: { aisle: aisleCode } }));
  }

  wbTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateWorkbenchAisle(tab.dataset.wbAisle, false));
    tab.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const dir = event.key === 'ArrowRight' ? 1 : -1;
        const next = wbTabs[(index + dir + wbTabs.length) % wbTabs.length];
        activateWorkbenchAisle(next.dataset.wbAisle, true);
      }
    });
  });

  // Wire all [data-launch-aisle] triggers (Aisle 01-06 cards + Hero quick links)
  const launchers = Array.from(document.querySelectorAll('[data-launch-aisle]'));
  launchers.forEach((el) => {
    const launch = () => {
      const aisle = el.dataset.launchAisle;
      if (!aisle) return;
      activateWorkbenchAisle(aisle, false);
      if (workbenchEl) {
        workbenchEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    el.addEventListener('click', launch);
    if (el.tagName !== 'BUTTON' && el.tagName !== 'A') {
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          launch();
        }
      });
    }
  });

  // Subtab switcher inside workbench aisles
  document.querySelectorAll('[data-subtab-group]').forEach((group) => {
    const buttons = Array.from(group.querySelectorAll('[data-subtab]'));
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.subtab;
        buttons.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          const panel = document.getElementById(b.dataset.subtab);
          if (panel) {
            panel.classList.toggle('is-active', active);
            panel.hidden = !active;
          }
        });
        window.dispatchEvent(new CustomEvent('dali:subtab-activated', { detail: { subtab: targetId } }));
      });
    });
  });
})();
