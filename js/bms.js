/* bms.js - Basic Mapping Support (simplificado)
 *
 * Helpers para componer mapas de pantalla con el aspecto t&iacute;pico de las
 * aplicaciones CICS: cabecera con applid/tranid, t&iacute;tulo, l&iacute;nea de
 * mensaje y barra de teclas PF.
 */
(function (global) {
  'use strict';

  var BMS = {};

  BMS.APPLID = 'CICSSIM1';

  function pad(s, n) {
    s = String(s == null ? '' : s);
    return s.length >= n ? s.substr(0, n) : s + new Array(n - s.length + 1).join(' ');
  }
  BMS.pad = pad;

  /* Cabecera est&aacute;ndar (filas 1-2): tranid, t&iacute;tulo, applid, fecha/hora. */
  function z(n) { return (n < 10 ? '0' : '') + n; }
  BMS.z = z;

  BMS.header = function (term, tranid, title) {
    var now = new Date();
    var d = z(now.getDate()) + '/' + z(now.getMonth()+1) + '/' + now.getFullYear();
    var t = z(now.getHours()) + ':' + z(now.getMinutes()) + ':' + z(now.getSeconds());
    term.write(0, 0, pad(tranid, 6), 'cyan');
    term.write(0, 24, pad(title, 32), 'bright');
    term.write(0, 64, pad(BMS.APPLID, 8), 'cyan');
    term.write(1, 0, d, 'dim');
    term.write(1, 71, t, 'dim');
    term.write(2, 0, new Array(81).join('-'), 'dim');
  };

  /* L&iacute;nea de mensaje (fila 22) y barra PF (fila 23). */
  BMS.message = function (term, msg, cls) {
    term.write(21, 0, pad('', 80));
    term.write(21, 0, msg || '', cls || 'amber');
  };

  BMS.pfline = function (term, txt) {
    term.write(22, 0, new Array(81).join('-'), 'dim');
    term.write(23, 0, pad(txt || '', 80), 'cyan');
  };

  BMS.center = function (term, row, text, cls) {
    var col = Math.max(0, Math.floor((80 - String(text).length) / 2));
    term.write(row, col, text, cls);
  };

  global.BMS = BMS;
})(window);
