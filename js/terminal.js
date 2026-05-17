/* terminal.js - Emulaci&oacute;n de terminal IBM 3270
 *
 * Pantalla de 24 filas x 80 columnas. Cada celda tiene car&aacute;cter y
 * atributo (protegido/desprotegido, intensidad, color). El programa de
 * aplicaci&oacute;n dibuja "mapas BMS" sobre el buffer; el operador escribe en
 * los campos desprotegidos y env&iacute;a con una tecla AID (ENTER, PFn, PAn,
 * CLEAR), igual que un 3270 real.
 */
(function (global) {
  'use strict';

  var ROWS = 24, COLS = 80;

  function Terminal(rootEl) {
    this.el = rootEl;
    this.rows = ROWS;
    this.cols = COLS;
    this.cursor = 0;                 // posici&oacute;n lineal 0..1919
    this.inhibited = false;          // entrada inhibida (entre transacciones)
    this.aidHandler = null;          // callback(aidName, fields)
    this.buffer = new Array(ROWS * COLS);
    this.fields = [];                // campos de entrada activos del mapa
    this.clear();
    this._bindKeyboard();
    this._bindMouse();
    this.render();
  }

  Terminal.prototype.pos = function (row, col) { return row * COLS + col; };

  Terminal.prototype.clear = function () {
    for (var i = 0; i < ROWS * COLS; i++) {
      this.buffer[i] = { ch: ' ', cls: '', prot: true };
    }
    this.fields = [];
    this.cursor = 0;
  };

  /* Escribe texto protegido (literal/etiqueta) a partir de fila/col. */
  Terminal.prototype.write = function (row, col, text, cls) {
    var p = this.pos(row, col);
    text = String(text == null ? '' : text);
    for (var i = 0; i < text.length && p < ROWS * COLS; i++, p++) {
      this.buffer[p] = { ch: text.charAt(i), cls: cls || '', prot: true };
    }
  };

  /* Define un campo de entrada desprotegido. Devuelve el descriptor. */
  Terminal.prototype.field = function (spec) {
    var p = this.pos(spec.row, spec.col);
    var len = spec.length;
    var val = (spec.value == null ? '' : String(spec.value)).substr(0, len);
    for (var i = 0; i < len && p + i < ROWS * COLS; i++) {
      var ch = i < val.length ? val.charAt(i) : ' ';
      this.buffer[p + i] = {
        ch: ch,
        cls: 'input ' + (spec.cls || ''),
        prot: false
      };
    }
    var f = {
      name: spec.name,
      start: this.pos(spec.row, spec.col),
      length: len,
      cls: spec.cls || ''
    };
    this.fields.push(f);
    return f;
  };

  /* Lee el contenido actual de todos los campos -> { nombre: valor }. */
  Terminal.prototype.harvest = function () {
    var out = {};
    for (var i = 0; i < this.fields.length; i++) {
      var f = this.fields[i], s = '';
      for (var j = 0; j < f.length; j++) s += this.buffer[f.start + j].ch;
      out[f.name] = s.replace(/\s+$/, '');
    }
    return out;
  };

  Terminal.prototype.setCursorField = function (name) {
    for (var i = 0; i < this.fields.length; i++) {
      if (this.fields[i].name === name) { this.cursor = this.fields[i].start; return; }
    }
  };

  Terminal.prototype.inhibit = function (on) {
    this.inhibited = !!on;
    this.render();
  };

  /* --- Navegaci&oacute;n entre campos desprotegidos --- */
  Terminal.prototype._fieldAt = function (linpos) {
    for (var i = 0; i < this.fields.length; i++) {
      var f = this.fields[i];
      if (linpos >= f.start && linpos < f.start + f.length) return f;
    }
    return null;
  };

  Terminal.prototype._nextField = function (dir) {
    if (!this.fields.length) return;
    var ordered = this.fields.slice().sort(function (a, b) { return a.start - b.start; });
    var cur = this.cursor, target = null;
    if (dir > 0) {
      for (var i = 0; i < ordered.length; i++)
        if (ordered[i].start > cur) { target = ordered[i]; break; }
      if (!target) target = ordered[0];
    } else {
      for (var j = ordered.length - 1; j >= 0; j--)
        if (ordered[j].start < cur) { target = ordered[j]; break; }
      if (!target) target = ordered[ordered.length - 1];
    }
    this.cursor = target.start;
  };

  Terminal.prototype._bindMouse = function () {
    var self = this;
    this.el.addEventListener('mousedown', function (e) {
      var cell = e.target.closest && e.target.closest('.cell');
      if (cell && cell.dataset.pos != null) {
        var p = parseInt(cell.dataset.pos, 10);
        if (self._fieldAt(p)) self.cursor = p;
        else if (self.fields.length) self.cursor = self.fields[0].start;
        self.render();
      }
      self.el.focus();
    });
  };

  Terminal.prototype._bindKeyboard = function () {
    var self = this;
    this.el.addEventListener('keydown', function (e) {
      var aid = null;
      if (e.key === 'Enter') aid = 'ENTER';
      else if (e.key === 'Escape') aid = 'CLEAR';
      else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.key)) aid = 'PF' + e.key.substring(1);
      else if (e.key === 'PageUp') aid = 'PF7';
      else if (e.key === 'PageDown') aid = 'PF8';

      if (aid) {
        e.preventDefault();
        if (self.inhibited && aid !== 'CLEAR') return;
        var fields = self.harvest();
        if (self.aidHandler) self.aidHandler(aid, fields, self);
        return;
      }

      if (self.inhibited) { e.preventDefault(); return; }

      var f = self._fieldAt(self.cursor);

      if (e.key === 'Tab') {
        e.preventDefault();
        self._nextField(e.shiftKey ? -1 : 1);
        self.render();
        return;
      }
      if (e.key === 'ArrowLeft')  { e.preventDefault(); self.cursor = Math.max(0, self.cursor - 1); self.render(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); self.cursor = Math.min(ROWS*COLS-1, self.cursor + 1); self.render(); return; }
      if (e.key === 'ArrowUp')    { e.preventDefault(); self.cursor = Math.max(0, self.cursor - COLS); self.render(); return; }
      if (e.key === 'ArrowDown')  { e.preventDefault(); self.cursor = Math.min(ROWS*COLS-1, self.cursor + COLS); self.render(); return; }
      if (e.key === 'Home')       { e.preventDefault(); if (self.fields[0]) self.cursor = self.fields[0].start; self.render(); return; }

      if (e.key === 'Backspace') {
        e.preventDefault();
        if (f && self.cursor > f.start) {
          self.cursor--;
          self._shiftLeft(f, self.cursor);
        }
        self.render();
        return;
      }
      if (e.key === 'Delete') {
        e.preventDefault();
        if (f) self._shiftLeft(f, self.cursor);
        self.render();
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (!f) {            // saltar al primer campo desprotegido
          if (self.fields.length) { self.cursor = self.fields[0].start; f = self.fields[0]; }
          else return;
        }
        if (self.cursor < f.start + f.length) {
          self.buffer[self.cursor].ch = e.key;
          if (self.cursor < f.start + f.length - 1) self.cursor++;
        }
        self.render();
      }
    });
  };

  Terminal.prototype._shiftLeft = function (f, from) {
    for (var p = from; p < f.start + f.length - 1; p++)
      this.buffer[p].ch = this.buffer[p + 1].ch;
    this.buffer[f.start + f.length - 1].ch = ' ';
  };

  Terminal.prototype.render = function () {
    var html = '';
    for (var r = 0; r < ROWS; r++) {
      html += '<div class="row">';
      for (var c = 0; c < COLS; c++) {
        var p = r * COLS + c, cell = this.buffer[p];
        var cls = 'cell ' + cell.cls;
        if (p === this.cursor && !this.inhibited) cls += ' cursor';
        var ch = cell.ch === ' ' ? '&nbsp;'
               : cell.ch.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        html += '<span class="' + cls.trim() + '" data-pos="' + p + '">' + ch + '</span>';
      }
      html += '</div>';
    }
    this.el.innerHTML = html;
    var leds = global.__cicsLeds;
    if (leds) leds.input(this.inhibited);
  };

  global.Terminal = Terminal;
})(window);
