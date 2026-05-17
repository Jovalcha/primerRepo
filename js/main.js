/* main.js - Arranque del simulador CICS
 *
 * Crea la terminal 3270, inicializa la region, instala programas y
 * ficheros, y conecta el manejador de teclas AID que implementa el
 * despacho pseudoconversacional de transacciones.
 */
(function (global) {
  'use strict';

  function led(id, on, alert) {
    var e = document.getElementById(id);
    if (!e) return;
    e.classList.toggle('on', !!on);
    e.classList.toggle('alert', !!alert);
  }

  global.__cicsLeds = {
    input: function (inhibited) { led('led-input', inhibited, true); },
    tx: function (active) { led('led-tx', active); }
  };

  document.addEventListener('DOMContentLoaded', function () {
    var screenEl = document.getElementById('cics-screen');
    var term = new Terminal(screenEl);
    term.id = 'T001';

    var region = new CicsRegion();
    installPrograms(region);

    led('led-power', true);

    // Pantalla inicial
    region._showGoodMorning(term);
    screenEl.focus();

    // Despachador AID (pseudoconversacional)
    term.aidHandler = function (aid, fields) {
      var st = region.terminals[term.id] || (region.terminals[term.id] = {});

      global.__cicsLeds.tx(true);

      if (st.nextTran) {
        // Reanuda la transacci&oacute;n pendiente con la COMMAREA guardada
        var tran = st.nextTran, ca = st.commarea;
        st.nextTran = null; st.commarea = null;
        region.startTask(tran, term, { aid: aid, fields: fields, commarea: ca });
      } else if (aid === 'CLEAR') {
        region._showGoodMorning(term);
      } else if (aid === 'ENTER') {
        var tid = (fields.TRANID || '').trim().toUpperCase();
        if (tid) region.startTask(tid, term, { aid: aid, fields: fields });
        else region._showGoodMorning(term);
      } else {
        region._showGoodMorning(term);
      }

      global.__cicsLeds.tx(false);
      screenEl.focus();
    };

    // Accesible desde la consola del navegador para depurar
    global.CICS = { region: region, term: term };
  });
})(window);
