/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA */
/** global: OCP */
/** global: OC */
'use strict';

if (!OCA.Analytics) {
    /**
     * @namespace
     */
    OCA.Analytics = {};
}
/** Shared dialog frame, actions and keyboard behavior. */
OCA.Analytics.Dialog = {
    open({title, variant = 'simple', compact = false, content, actions = [], onClose, initialFocus,
        prefix = 'analyticsDialog', id = prefix + 'Container', closeId = prefix + 'BtnClose'}) {
        const fragment = document.importNode(document.getElementById('templateAnalyticsDialog').content, true);
        const overlay = fragment.firstElementChild;
        const dialog = overlay.querySelector('.analyticsDialog');
        const heading = dialog.querySelector('.analyticsDialogTitle');
        const close = dialog.querySelector('.analyticsDialogClose');
        const body = dialog.querySelector('.analyticsDialogContent');
        const footer = dialog.querySelector('.analyticsDialogButtonrow');

        overlay.id = prefix + 'Overlay';
        dialog.id = id;
        dialog.classList.toggle('analyticsDialog--enhanced', variant === 'enhanced');
        dialog.classList.toggle('analyticsDialog--compact', compact);
        heading.id = prefix + 'Header';
        heading.textContent = title;
        dialog.setAttribute('aria-labelledby', heading.id);
        close.id = closeId;
        close.addEventListener('click', onClose);
        dialog.querySelector('.analyticsDialogGuidance').id = prefix + 'Guidance';
        body.id = prefix + 'Content';
        if (content) body.append(content);

        for (const action of actions) {
            const button = document.importNode(document.getElementById('templateAnalyticsDialogAction').content, true).firstElementChild;
            button.id = action.id;
            button.classList.add(action.primary ? 'analyticsPrimary' : 'analyticsSecondary');
            if (action.leading) button.classList.add('analyticsDialogButtonLeading');
            if (action.className) button.classList.add(...action.className.trim().split(/\s+/));
            button.textContent = action.label;
            button.addEventListener('click', action.onClick);
            footer.append(button);
        }
        if (!actions.length) footer.remove();

        // A data preview or picker can open above an existing wizard.
        const parent = document.querySelector('.analyticsDialogDim > .analyticsDialog:not([inert])');
        document.body.append(fragment);
        this.activate(dialog, onClose, initialFocus ? dialog.querySelector(initialFocus) : dialog);
        if (parent) {
            parent.inert = true;
            dialog._analyticsDialogParent = parent;
        }
        return dialog;
    },

    close(dialog) {
        if (!dialog?.isConnected) return;
        dialog._analyticsDialogCleanup?.();
        dialog.closest('.analyticsDialogDim').remove();
        if (dialog._analyticsDialogParent) dialog._analyticsDialogParent.inert = false;
        dialog._analyticsDialogDeactivate?.();
    },

    focusable: function (container) {
        return [...container.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
            .filter(element => element.tabIndex >= 0 && !element.disabled && !element.closest('[inert]')
                && element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
    },

    activate: function (container, close, initialFocus = container) {
        const opener = document.activeElement;
        const fallback = opener?.closest('#optionsMenu') ? document.getElementById('optionsMenuIcon')
            : document.getElementById('newReportButton');
        container.setAttribute('role', 'dialog');
        container.setAttribute('aria-modal', 'true');
        container.tabIndex = -1;
        const onKeydown = event => {
            if (event.defaultPrevented) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
            } else if (event.key === 'Tab') {
                const controls = OCA.Analytics.Dialog.focusable(container);
                const index = controls.indexOf(document.activeElement);
                if (!controls.length || index < 0 || (!event.shiftKey && index === controls.length - 1)
                    || (event.shiftKey && index === 0)) {
                    event.preventDefault();
                    (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
                }
            }
        };
        container.addEventListener('keydown', onKeydown);
        container._analyticsDialogDeactivate = () => {
            container.removeEventListener('keydown', onKeydown);
            const target = opener?.isConnected && opener.getClientRects().length ? opener : fallback;
            target?.focus({preventScroll: true});
        };
        initialFocus.focus({preventScroll: true});
    },
};

/**
 * @namespace OCA.Analytics.Wizard
 */
OCA.Analytics.Wizard = {
    open: function ({title, template, actions, initialFocus, onClose = OCA.Analytics.Wizard.close}) {
        if (document.getElementById('analyticsWizard')) return null;
        return OCA.Analytics.Dialog.open({
            id: 'analyticsWizard', prefix: 'wizard', closeId: 'wizardClose',
            variant: 'enhanced', compact: true, title, actions, initialFocus, onClose,
            content: document.importNode(document.getElementById(template).content, true),
        });
    },

    showFirstStart: function () {
        const slides = ['wizard-start', 'wizard-charts', 'wizard-filter', 'wizard-datasource', 'wizard-dataload', 'wizardFinal'];
        let current = 0;
        const wizard = OCA.Analytics.Wizard.open({
            // TRANSLATORS: Title of the introduction to Analytics.
            title: t('analytics', 'Introduction'),
            template: 'wizardIntroduction',
            actions: [
                // TRANSLATORS: Go to the previous introduction slide.
                {id: 'wizardPrevious', label: t('analytics', 'Back'), leading: true, onClick: () => showSlide(current - 1)},
                // TRANSLATORS: Go to the next introduction slide.
                {id: 'wizardNext', label: t('analytics', 'Next'), primary: true, onClick: () => showSlide(current + 1)},
                {id: 'wizardDemo', label: t('analytics', 'Create Demo'), onClick: OCA.Analytics.Wizard.demo},
                {id: 'wizardEnd', label: t('analytics', 'Start using Analytics'), primary: true, onClick: OCA.Analytics.Wizard.close},
            ],
        });
        if (!wizard) return;
        const body = wizard.querySelector('#pageBody');
        const dots = slides.map(() => {
            const dot = document.createElement('span');
            dot.className = 'dot';
            wizard.querySelector('#wizardFooter').append(dot);
            return dot;
        });
        const showSlide = index => {
            current = index;
            const last = index === slides.length - 1;
            const page = document.importNode(document.getElementById(slides[index]).content, true).firstElementChild;
            page.id = slides[index] + 'Page';
            body.replaceChildren(page);
            body.scrollTop = 0;
            dots.forEach((dot, i) => dot.classList.toggle('active', i === index));
            wizard.querySelector('#wizardPrevious').hidden = index === 0;
            wizard.querySelector('#wizardNext').hidden = last;
            wizard.querySelector('#wizardDemo').hidden = !last;
            wizard.querySelector('#wizardEnd').hidden = !last;
            if (last) OCA.Analytics.Wizard.dismissWizard();
            const heading = page.querySelector('h3, .description > p');
            heading.tabIndex = -1;
            heading.focus({preventScroll: true});
        };
        showSlide(0);
    },

    close: function () {
        OCA.Analytics.Dialog.close(document.getElementById('analyticsWizard'));
    },

    dismissWizard: function () {
        let xhr = new XMLHttpRequest();
        xhr.open('POST', OC.generateUrl('apps/analytics/wizard'), true);
        xhr.setRequestHeader('requesttoken', OC.requestToken);
        xhr.setRequestHeader('OCS-APIREQUEST', 'true');
        xhr.send();
    },

    demo: async function ({firstStart = false} = {}) {
        if (OCA.Analytics.Wizard.demoInstalling) return;
        OCA.Analytics.Wizard.demoInstalling = true;
        try {
            const response = await fetch(OC.generateUrl('apps/analytics/demo'), {
                method: 'POST', headers: OCA.Analytics.headers(),
            });
            const result = await response.json();
            if (!response.ok || !(Number(result.panoramaId) > 0)) throw new Error('Demo import failed');
            OCA.Analytics.Wizard.dismissWizard();
            OCA.Analytics.Wizard.close();
            window.location.href = OC.generateUrl('apps/analytics/pa/' + result.panoramaId) + (firstStart ? '#first-start' : '');
        } catch (error) {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Import failed'));
        } finally {
            OCA.Analytics.Wizard.demoInstalling = false;
        }
    },
};

/**
 * @namespace OCA.Analytics.WhatsNew
 */
OCA.Analytics.WhatsNew = {

    whatsnew: function (options) {
        options = options || {}

        let xhr = new XMLHttpRequest();
        xhr.open('GET', OC.generateUrl('apps/analytics/whatsnew?format=json'), true);
        xhr.setRequestHeader('requesttoken', OC.requestToken);
        xhr.setRequestHeader('OCS-APIREQUEST', 'true');

        xhr.onreadystatechange = function () {
            if (xhr.readyState === 4 && xhr.status !== 204) {
                let data = JSON.parse(xhr.response);
                OCA.Analytics.WhatsNew.show(data, xhr);
            }
        };
        xhr.send();
    },

    dismiss: function (version) {
        let params = 'version=' + encodeURIComponent(version);
        let xhr = new XMLHttpRequest();
        xhr.open('POST', OC.generateUrl('apps/analytics/whatsnew'), true);
        xhr.setRequestHeader('requesttoken', OC.requestToken);
        xhr.setRequestHeader('OCS-APIREQUEST', 'true');
        xhr.setRequestHeader('Content-type', 'application/x-www-form-urlencoded');
        xhr.send(params);
        document.querySelectorAll('.whatsNewPopover').forEach((popover) => popover.remove());
    },

    show: function (data, xhr) {
        if (xhr.status !== 200) {
            return
        }

        let item, menuItem, text, icon

        const div = document.createElement('div')
        div.classList.add('popovermenu', 'open', 'whatsNewPopover', 'menu-left')

        const list = document.createElement('ul')

        // header
        item = document.createElement('li')
        menuItem = document.createElement('span')
        menuItem.className = 'menuitem'

        text = document.createElement('span')
        text.innerText = t('core', 'New in') + ' ' + data['product']
        text.className = 'caption'
        menuItem.appendChild(text)

        icon = document.createElement('span')
        icon.className = 'icon-close'
        icon.onclick = function () {
            OCA.Analytics.WhatsNew.dismiss(data['version'])
        }
        menuItem.appendChild(icon)

        item.appendChild(menuItem)
        list.appendChild(item)

        // Highlights
        for (const i in data['whatsNew']['regular']) {
            const whatsNewTextItem = data['whatsNew']['regular'][i]
            item = document.createElement('li')

            menuItem = document.createElement('span')
            menuItem.className = 'menuitem'

            icon = document.createElement('span')
            icon.className = 'icon-checkmark'
            menuItem.appendChild(icon)

            text = document.createElement('p')
            text.textContent = whatsNewTextItem
            menuItem.appendChild(text)

            item.appendChild(menuItem)
            list.appendChild(item)
        }

        // Changelog URL
        if (data['changelogURL'] !== undefined) {
            item = document.createElement('li')

            menuItem = document.createElement('a')
            menuItem.href = data['changelogURL']
            menuItem.rel = 'noreferrer noopener'
            menuItem.target = '_blank'

            icon = document.createElement('span')
            icon.className = 'icon-link'
            menuItem.appendChild(icon)

            text = document.createElement('span')
            text.innerText = t('core', 'View changelog')
            menuItem.appendChild(text)

            item.appendChild(menuItem)
            list.appendChild(item)
        }

        div.appendChild(list)
        document.body.appendChild(div)
    },
}
/**
 * @namespace OCA.Analytics.Notification
 */
OCA.Analytics.Notification = {
    draggedItem: null,
    DEFAULT_DIALOG_OPTIONS: {
        variant: 'simple',
        documentationUrl: null,
        leadingAction: null,
        showActions: true,
        closeOnly: false,
    },

    closeExistingDialog: function () {
        if (document.getElementById('analyticsDialogContainer') || document.getElementById('analyticsDialogOverlay')) {
            OCA.Analytics.Notification.dialogClose();
        }
    },

    info: function (header, text, guidance) {
        const dialog = OCA.Analytics.Notification.htmlDialogInitiate(header, null, {
            closeOnly: true, primaryLabel: t('analytics', 'OK'),
        });
        const hint = dialog.querySelector('.analyticsDialogGuidance');
        hint.innerHTML = guidance || '';
        hint.hidden = !guidance;
        dialog.querySelector('.analyticsDialogContent').innerHTML = text;
    },

    confirm: function (header, text, callback) {
        const dialog = OCA.Analytics.Notification.htmlDialogInitiate(header, callback, {
            initialFocus: '#analyticsDialogBtnGo',
        });
        dialog.querySelector('.analyticsDialogContent').innerHTML = text;
    },

    /**
     * Function to display notifications.
     * @param {('info'|'success'|'error')} type - The type of the notification.
     * @param {string} message - The notification message.
     */
    notification: function (type, message) {
        if (type === 'success') {
            OCP.Toast.success(message)
        } else if (type === 'error') {
            OCP.Toast.error(message)
        } else {
            OCP.Toast.info(message)
        }
    },

    /**
     * @param {string} header Popup header as text
     * @param {Function|null} callback Handler for OK, ignored in close-only dialogs
     * @param {object} [options] Dialog layout and actions
     * @param {boolean} [options.closeOnly] Show only Close in the action row
     * @returns {HTMLElement} The active dialog
     */
    htmlDialogInitiate: function (header, callback, options = {}) {
        const dialogOptions = OCA.Analytics.Notification.normalizeDialogOptions(options);
        OCA.Analytics.Notification.closeExistingDialog();
        const onClose = OCA.Analytics.Notification.dialogClose;
        const actions = [];
        if (dialogOptions.showActions) {
            if (dialogOptions.leadingAction) {
                actions.push({...dialogOptions.leadingAction, id: 'analyticsDialogBtnLeading', leading: true});
            }
            if (!dialogOptions.closeOnly) {
                actions.push({id: 'analyticsDialogBtnCancel', label: t('analytics', 'Cancel'), onClick: onClose});
            }
            // TRANSLATORS: Verb, dismiss the dialog.
            const closeLabel = t('analytics', 'Close');
            actions.push({
                id: 'analyticsDialogBtnGo', primary: true,
                label: dialogOptions.primaryLabel || (dialogOptions.closeOnly ? closeLabel : t('analytics', 'OK')),
                onClick: dialogOptions.closeOnly ? onClose : callback,
            });
        }
        const loading = document.createElement('div');
        loading.className = 'get-metadata icon-loading';
        const dialog = OCA.Analytics.Dialog.open({
            title: header, variant: dialogOptions.variant, content: loading,
            actions, onClose, initialFocus: dialogOptions.initialFocus,
        });
        dialog._analyticsDialogOptions = dialogOptions;
        return dialog;
    },

    htmlDialogUpdate: function (content, guidance, options = null) {
        const dialogContainer = document.getElementById('analyticsDialogContainer');
        if (!dialogContainer) {
            return;
        }

        const dialogOptions = OCA.Analytics.Notification.normalizeDialogOptions({
            ...(dialogContainer._analyticsDialogOptions || {}),
            ...(options || {})
        });
        dialogContainer._analyticsDialogOptions = dialogOptions;
        dialogContainer.classList.toggle('analyticsDialog--enhanced', dialogOptions.variant === 'enhanced');

        const contentElement = document.getElementById('analyticsDialogContent');
        const guidanceElement = document.getElementById('analyticsDialogGuidance');

        if (typeof dialogContainer._analyticsDialogCleanup === 'function') {
            dialogContainer._analyticsDialogCleanup();
            dialogContainer._analyticsDialogCleanup = null;
        }

        contentElement.innerHTML = '';
		if (guidance instanceof Node) {
			guidanceElement.replaceChildren(guidance);
			guidanceElement.hidden = false;
		} else {
			guidanceElement.innerHTML = guidance;
			guidanceElement.hidden = guidance === '';
		}

        if (dialogOptions.variant === 'enhanced') {
            dialogContainer._analyticsDialogCleanup = OCA.Analytics.Notification.renderEnhancedDialogContent(
                contentElement,
                content,
                dialogOptions
            );
        } else {
            contentElement.appendChild(content);
        }
        if (!dialogContainer.contains(document.activeElement) || document.activeElement === dialogContainer) {
            (OCA.Analytics.Dialog.focusable(contentElement)[0] || dialogContainer).focus({preventScroll: true});
        }
    },

    htmlDialogUpdateAdd: function (guidance) {
        const hint = document.getElementById('analyticsDialogGuidance');
        if (!hint) return;
        hint.hidden = false;
        hint.append(document.createElement('br'), guidance);
        hint.scrollTop = hint.scrollHeight;
    },

    dialogClose: function () {
        OCA.Analytics.Dialog.close(document.getElementById('analyticsDialogContainer'));
    },

    normalizeDialogOptions: function (options = {}) {
        const dialogOptions = {
            ...OCA.Analytics.Notification.DEFAULT_DIALOG_OPTIONS,
            ...(options || {}),
        };

        dialogOptions.variant = dialogOptions.variant === 'enhanced' ? 'enhanced' : 'simple';
        dialogOptions.documentationUrl = typeof dialogOptions.documentationUrl === 'string' && dialogOptions.documentationUrl !== ''
            ? dialogOptions.documentationUrl
            : null;
        dialogOptions.showActions = dialogOptions.showActions !== false;
        dialogOptions.closeOnly = dialogOptions.closeOnly === true;

        if (dialogOptions.closeOnly || !dialogOptions.leadingAction || typeof dialogOptions.leadingAction.onClick !== 'function') {
            dialogOptions.leadingAction = null;
        }

        return dialogOptions;
    },

    renderEnhancedDialogContent: function (contentRoot, content, options) {
        const sectionScrollOffset = 24;
        const createSectionIcon = function (className, iconUrl) {
            if (!iconUrl) {
                return null;
            }

            const icon = document.createElement('span');
            icon.className = className;
            icon.setAttribute('aria-hidden', 'true');
            icon.style.setProperty('--analytics-dialog-section-icon', `url("${iconUrl}")`);
            return icon;
        };
        const layout = document.createElement('div');
        layout.className = 'analyticsEnhancedDialogLayout';

        const nav = document.createElement('div');
        nav.className = 'analyticsEnhancedDialogNav';

        const navList = document.createElement('div');
        navList.className = 'analyticsEnhancedDialogNavList';
        nav.appendChild(navList);

        const panel = document.createElement('div');
        panel.className = 'analyticsEnhancedDialogPanel';
        panel.appendChild(content);

        layout.appendChild(nav);
        layout.appendChild(panel);
        contentRoot.appendChild(layout);

        const sections = Array.from(panel.querySelectorAll('.analyticsDialogSection'))
            .filter(section => !section.hidden);
        if (sections.length === 0) {
            nav.remove();
            return null;
        }

        const navLinks = [];
        let navigationTarget = null;
        let navigationTimer = null;
        // offsetTop can be relative to the dialog rather than the scrolling panel.
        const sectionTop = section => section.getBoundingClientRect().top
            - panel.getBoundingClientRect().top + panel.scrollTop - panel.clientTop;
        const releaseNavigationTarget = function () {
            clearTimeout(navigationTimer);
            navigationTimer = setTimeout(() => { navigationTarget = null; }, 150);
        };
        sections.forEach((section, index) => {
            const heading = section.querySelector('h2');
            const label = heading ? heading.textContent.trim() : t('analytics', 'Chart options');
            const sectionId = section.id || 'analyticsDialogSection' + index;
            const sectionIconUrl = section.dataset.sectionIcon ? section.dataset.sectionIcon.trim() : '';
            section.id = sectionId;

            if (heading) {
                heading.classList.add('analyticsDialogSectionHeading');
                if (!heading.querySelector('.analyticsDialogSectionIcon')) {
                    const headingIcon = createSectionIcon('analyticsDialogSectionIcon', sectionIconUrl);
                    if (headingIcon) {
                        heading.prepend(headingIcon);
                    }
                }
            }

            const link = document.createElement('a');
            link.className = 'analyticsEnhancedDialogNavButton';
            link.href = '#' + sectionId;
            link.dataset.target = sectionId;

            const navIcon = createSectionIcon('analyticsEnhancedDialogNavIcon', sectionIconUrl);
            if (navIcon) {
                link.appendChild(navIcon);
            }

            const labelText = document.createElement('span');
            labelText.className = 'analyticsEnhancedDialogNavLabel';
            labelText.textContent = label;
            link.appendChild(labelText);

            link.addEventListener('click', function (event) {
                event.preventDefault();
                navigationTarget = sectionId;
                releaseNavigationTarget();
                const panelPaddingTop = parseInt(window.getComputedStyle(panel).paddingTop, 10) || 0;
                const targetTop = Math.max(sectionTop(section) - panelPaddingTop - sectionScrollOffset, 0);
                panel.scrollTo({top: targetTop, behavior: 'smooth'});
                OCA.Analytics.Notification.updateEnhancedDialogActiveSection(navLinks, sectionId);
            });

            navLinks.push(link);
            navList.appendChild(link);
        });

        if (options.documentationUrl) {
            const documentationLink = document.createElement('a');
            documentationLink.className = 'analyticsEnhancedDialogDocLink';
            documentationLink.href = options.documentationUrl;
            documentationLink.target = '_blank';
            documentationLink.rel = 'noreferrer noopener';
            documentationLink.textContent = t('analytics', 'Open documentation');
            nav.appendChild(documentationLink);
        }

        const syncActiveSection = function () {
            // Keep the clicked destination active while smooth scrolling settles,
            // including sections near the end that cannot reach the panel's top.
            if (navigationTarget) {
                OCA.Analytics.Notification.updateEnhancedDialogActiveSection(navLinks, navigationTarget);
                releaseNavigationTarget();
                return;
            }
            const panelPaddingTop = parseInt(window.getComputedStyle(panel).paddingTop, 10) || 0;
            const panelTop = panel.scrollTop + panelPaddingTop + sectionScrollOffset;
            let activeSectionId = sections[0].id;

            sections.forEach((section) => {
                if (sectionTop(section) <= panelTop + 1) {
                    activeSectionId = section.id;
                }
            });

            OCA.Analytics.Notification.updateEnhancedDialogActiveSection(navLinks, activeSectionId);
        };

        panel.addEventListener('scroll', syncActiveSection, {passive: true});
        syncActiveSection();

        return function () {
            clearTimeout(navigationTimer);
            panel.removeEventListener('scroll', syncActiveSection);
        };
    },

    updateEnhancedDialogActiveSection: function (navLinks, activeSectionId) {
        navLinks.forEach((link) => {
            link.classList.toggle('analyticsEnhancedDialogNavButton--active', link.dataset.target === activeSectionId);
        });
    },

    handleDragStart: function (e) {
        OCA.Analytics.Notification.draggedItem = this;
        e.dataTransfer.effectAllowed = "move";
    },

    handleDragOver: function (e) {
        if (e.preventDefault) {
            e.preventDefault();
        }
        e.dataTransfer.dropEffect = "move";
        return false;
    },

    handleDrop: function (e) {
        if (e.stopPropagation) {
            e.stopPropagation();
        }
        if (OCA.Analytics.Notification.draggedItem !== this) {
            this.parentNode.insertBefore(OCA.Analytics.Notification.draggedItem, this);
        }
        return false;
    },
}
