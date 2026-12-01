// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Settings toggle that picks how soon the screen dims when idle.
//
// How gnome-settings-daemon 50 decides:
//   * Power Saver profile -> always dims after 30 s
//   * idle-delay == 0     -> dims after 60 s, screen never turns off
//   * otherwise           -> dims after idle-delay / 2, turns off after idle-delay

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {QuickMenuToggle, SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';

const ICON = 'display-brightness-symbolic';
const DIM_MINUTES = [1, 2, 5, 10, 15, 30];

function formatDuration(seconds) {
    if (seconds < 60)
        return `${seconds} s`;
    return `${Math.round(seconds / 6) / 10} min`;
}

const DimToggle = GObject.registerClass(
class DimToggle extends QuickMenuToggle {
    _init() {
        super._init({
            title: 'Dimming',
            iconName: ICON,
            toggleMode: true,
        });

        this._session = new Gio.Settings({schema_id: 'org.gnome.desktop.session'});
        this._power = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.power'});
        this._profiles = Gio.PowerProfileMonitor.dup_default();

        this._power.bind('idle-dim', this, 'checked', Gio.SettingsBindFlags.DEFAULT);

        // idle-delay value -> menu item
        this._items = new Map();
        for (const minutes of DIM_MINUTES) {
            const delay = minutes * 120;
            this._items.set(delay, this.menu.addAction(`Dim after ${minutes} min`,
                () => this._session.set_uint('idle-delay', delay)));
        }
        this._items.set(0, this.menu.addAction('Never turn off (dims after 1 min)',
            () => this._session.set_uint('idle-delay', 0)));

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._saverItem = this.menu.addAction(
            'Power Saver dims after 30 s – switch to Balanced',
            () => this._setBalanced());

        this._session.connectObject('changed::idle-delay', () => this._sync(), this);
        this._power.connectObject('changed::idle-dim', () => this._sync(), this);
        this._profiles.connectObject('notify::power-saver-enabled', () => this._sync(), this);
        this._sync();
    }

    _sync() {
        const delay = this._session.get_uint('idle-delay');
        const saver = this._profiles.power_saver_enabled;

        for (const [value, item] of this._items) {
            item.setOrnament(value === delay
                ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NO_DOT);
        }

        if (saver)
            this.subtitle = '30 s (Power Saver)';
        else if (!this.checked)
            this.subtitle = 'Off';
        else
            this.subtitle = `after ${formatDuration(delay === 0 ? 60 : delay / 2)}`;

        this.menu.setHeader(ICON, 'Screen Dimming', delay === 0
            ? 'Screen never turns off'
            : `Screen turns off and locks after ${formatDuration(delay)}`);
        this._saverItem.visible = saver;
    }

    _setBalanced() {
        Gio.DBus.system.call(
            'org.freedesktop.UPower.PowerProfiles',
            '/org/freedesktop/UPower/PowerProfiles',
            'org.freedesktop.DBus.Properties',
            'Set',
            new GLib.Variant('(ssv)', [
                'org.freedesktop.UPower.PowerProfiles',
                'ActiveProfile',
                new GLib.Variant('s', 'balanced'),
            ]),
            null, Gio.DBusCallFlags.NONE, -1, null, null);
    }

    destroy() {
        Gio.Settings.unbind(this, 'checked');
        super.destroy();
    }
});

const DimIndicator = GObject.registerClass(
class DimIndicator extends SystemIndicator {
    _init() {
        super._init();
        this.quickSettingsItems.push(new DimToggle());
    }
});

export default class ScreenDimTimerExtension extends Extension {
    enable() {
        this._indicator = new DimIndicator();
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        this._indicator.quickSettingsItems.forEach(item => item.destroy());
        this._indicator.destroy();
        this._indicator = null;
    }
}
