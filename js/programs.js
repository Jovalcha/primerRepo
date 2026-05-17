/* programs.js - Transacciones y programas de aplicaci&oacute;n
 *
 * Cada programa es una rutina run(ctx) que usa la API EXEC CICS del
 * Context. El modelo es pseudoconversacional: el programa pinta un mapa,
 * hace RETURN TRANSID(siguiente) con una COMMAREA y termina; cuando el
 * operador pulsa una tecla AID el motor reanuda la transacci&oacute;n con esa
 * COMMAREA para ejecutar el siguiente paso.
 */
(function (global) {
  'use strict';

  function installPrograms(region) {

    var RESP = region.RESP;

    /* ============ DFHHELLO / HELO : Hola Mundo ============ */
    region.defineProgram('DFHHELLO', function (ctx) {
      if (ctx.aid === 'PF3' || ctx.aid === 'CLEAR') return ctx.return();
      var ft = ctx.formatTime();
      ctx.sendMap(function (t, B) {
        B.header(t, 'HELO', 'HOLA MUNDO');
        B.center(t, 8,  '¡HOLA, MUNDO!', 'bright');
        B.center(t, 10, 'Su primera transacción CICS se ha ejecutado.', 'amber');
        B.center(t, 12, 'Tarea número . : ' + ctx.eib.eibtaskn, 'cyan');
        B.center(t, 13, 'Fecha / Hora . : ' + ft.date + '  ' + ft.time, 'cyan');
        B.center(t, 14, 'Usuario. . . . : ' + ctx.currentUser(), 'cyan');
        B.message(t, 'DFH0001I Transacción HELO completada.');
        B.pfline(t, 'ENTER=Refrescar   PF3=Salir');
      });
      ctx.returnTransid('HELO');
    }, 'Programa de ejemplo Hola Mundo');

    /* ============ CTIM : Reloj ============ */
    region.defineProgram('DFHCLOCK', function (ctx) {
      if (ctx.aid === 'PF3' || ctx.aid === 'CLEAR') return ctx.return();
      var ft = ctx.formatTime(ctx.asktime());
      ctx.sendMap(function (t, B) {
        B.header(t, 'CTIM', 'RELOJ DEL SISTEMA');
        B.center(t, 9,  ft.time, 'bright');
        B.center(t, 11, ft.date, 'amber');
        B.center(t, 14, 'EXEC CICS ASKTIME ABSTIME(...)', 'dim');
        B.message(t, 'Pulse ENTER para actualizar la hora.');
        B.pfline(t, 'ENTER=Actualizar   PF3=Salir');
      });
      ctx.returnTransid('CTIM');
    }, 'Reloj (EXEC CICS ASKTIME)');

    /* ============ CESN : Inicio de sesi&oacute;n ============ */
    region.defineProgram('DFHSNP', function (ctx) {
      var ca = ctx.eib.eibcalen ? ctx.commarea : null;
      if (ca && ctx.aid === 'ENTER') {
        var f = ctx.receiveMap();
        if (ctx.signon(f.USERID || '', f.PASSW || '')) {
          ctx.sendMap(function (t, B) {
            B.header(t, 'CESN', 'INICIO DE SESION');
            B.center(t, 10, 'DFHCE3549 Conexión completada para el usuario ' +
              (f.USERID || '').toUpperCase(), 'bright');
            B.center(t, 12, 'Ya puede ejecutar transacciones.', 'amber');
            B.pfline(t, 'CLEAR=Continuar');
          });
          return ctx.return();
        }
      }
      ctx.sendMap(function (t, B) {
        B.header(t, 'CESN', 'INICIO DE SESION');
        B.center(t, 7, 'CICS TRANSACTION SERVER - SIGN ON', 'bright');
        t.write(11, 24, 'Usuario . . :', 'cyan');
        t.field({ name: 'USERID', row: 11, col: 38, length: 8 });
        t.write(13, 24, 'Contraseña :', 'cyan');
        t.field({ name: 'PASSW', row: 13, col: 38, length: 8, cls: 'dark' });
        t.write(17, 14, 'Usuarios demo: CICSUSER/CICS  OPERATOR/SYS1  ADMIN/ADMIN', 'dim');
        t.setCursorField('USERID');
        if (ca && ctx.aid === 'ENTER')
          B.message(t, 'DFHCE3504 La combinación usuario/contraseña no es válida.', 'red');
        else
          B.message(t, 'Escriba sus credenciales y pulse ENTER.');
        B.pfline(t, 'ENTER=Validar   CLEAR=Cancelar');
      });
      ctx.returnTransid('CESN', { step: 'AUTH' });
    }, 'Sign-on (CESN)');

    /* ============ CESF : Cierre de sesi&oacute;n ============ */
    region.defineProgram('DFHSFP', function (ctx) {
      var who = ctx.currentUser();
      ctx.signoff();
      ctx.sendMap(function (t, B) {
        B.header(t, 'CESF', 'CIERRE DE SESION');
        B.center(t, 10, 'DFHCE3547 Desconexión completada (' + who + ').', 'bright');
        B.center(t, 12, 'Sesión finalizada en la terminal ' + ctx.eib.eibtrmid, 'amber');
        B.pfline(t, 'CLEAR=Continuar');
      });
      ctx.return();
    }, 'Sign-off (CESF)');

    /* ============ CMNU : Men&uacute; principal ============ */
    var MENU = [
      ['1', 'CUST', 'Mantenimiento de clientes (fichero VSAM)'],
      ['2', 'CTIM', 'Reloj del sistema (ASKTIME)'],
      ['3', 'HELO', 'Programa Hola Mundo'],
      ['4', 'CEMT', 'Terminal maestro (inquire/set)'],
      ['5', 'CECI', 'Intérprete de comandos EXEC CICS'],
      ['6', 'CESN', 'Iniciar sesión'],
      ['7', 'CESF', 'Cerrar sesión'],
      ['8', 'CESL', 'Acerca de / estado de la región']
    ];
    region.defineProgram('DFHMENU', function (ctx) {
      if (ctx.eib.eibcalen && ctx.aid === 'ENTER') {
        var sel = (ctx.receiveMap().OPT || '').trim();
        if (ctx.aid === 'PF3') return ctx.return();
        for (var i = 0; i < MENU.length; i++) {
          if (MENU[i][0] === sel || MENU[i][1] === sel.toUpperCase())
            return ctx.xctl(region.pct[MENU[i][1]].program);
        }
        if (sel) {
          ctx.sendMap(menuMap('Opción "' + sel + '" no válida.', 'red'));
          return ctx.returnTransid('CMNU', { step: 'SEL' });
        }
      }
      if (ctx.aid === 'PF3' || ctx.aid === 'CLEAR') return ctx.return();
      ctx.sendMap(menuMap('Seleccione una opción y pulse ENTER.'));
      ctx.returnTransid('CMNU', { step: 'SEL' });

      function menuMap(msg, cls) {
        return function (t, B) {
          B.header(t, 'CMNU', 'MENU PRINCIPAL');
          B.center(t, 4, 'SIMULADOR CICS TRANSACTION SERVER', 'bright');
          for (var i = 0; i < MENU.length; i++) {
            t.write(7 + i, 20, MENU[i][0] + '. ' + B.pad(MENU[i][1], 6), 'amber');
            t.write(7 + i, 30, MENU[i][2], 'cyan');
          }
          t.write(18, 20, 'Opción ===>', 'cyan');
          t.field({ name: 'OPT', row: 18, col: 32, length: 8, cls: 'bright' });
          t.setCursorField('OPT');
          B.message(t, msg, cls || 'amber');
          B.pfline(t, 'ENTER=Seleccionar   PF3/CLEAR=Salir');
        };
      }
    }, 'Menú principal');

    /* ============ CESL : Acerca de / estado ============ */
    region.defineProgram('DFHABOUT', function (ctx) {
      if (ctx.aid === 'PF3' || ctx.aid === 'CLEAR') return ctx.return();
      var up = Math.floor((Date.now() - region.startTime.getTime()) / 1000);
      ctx.sendMap(function (t, B) {
        B.header(t, 'CESL', 'ESTADO DE LA REGION');
        var rows = [
          ['APPLID. . . . . . :', region.applid],
          ['Transacciones (PCT):', String(Object.keys(region.pct).length)],
          ['Programas (PPT). . :', String(Object.keys(region.ppt).length)],
          ['Ficheros (FCT). . :', String(Object.keys(region.fct).length)],
          ['Tareas ejecutadas :', String(region.stats.transactions)],
          ['Operaciones E/S . :', String(region.stats.fileIO)],
          ['ABENDs. . . . . . :', String(region.stats.abends)],
          ['Uptime (seg). . . :', String(up)],
          ['Usuario terminal. :', ctx.currentUser()]
        ];
        for (var i = 0; i < rows.length; i++) {
          t.write(6 + i, 22, rows[i][0], 'cyan');
          t.write(6 + i, 44, rows[i][1], 'bright');
        }
        B.message(t, 'Simulador didáctico de CICS Transaction Server.');
        B.pfline(t, 'ENTER=Refrescar   PF3=Salir');
      });
      ctx.returnTransid('CESL');
    }, 'Acerca de / estadísticas');

    /* ============ CUST : Mantenimiento de clientes ============ */
    region.defineProgram('DFHCUST', function (ctx) {
      var ca = ctx.eib.eibcalen ? ctx.commarea : { screen: 'MENU' };
      if (ctx.aid === 'PF3') {
        if (ca.screen === 'MENU') return ctx.xctl('DFHMENU');
        return show('MENU', '');
      }
      if (ctx.aid === 'CLEAR') return ctx.return();

      var f = ctx.receiveMap();

      if (ca.screen === 'MENU' && ctx.aid === 'ENTER') {
        var act = (f.ACT || '').toUpperCase().trim();
        var id  = (f.CID || '').trim();
        if ('AIUDB'.indexOf(act) < 0 || (act !== 'B' && !id))
          return show('MENU', 'Indique acción (A/I/U/D/B) y nº de cliente.', 'red');
        if (act === 'B') return browse();
        if (act === 'A') return show('ADD', '', null, { CID: id });
        var rec = ctx.read('CUSTFILE', id);
        if (!rec) return show('MENU', 'DFHFC0001 Cliente ' + id + ' no encontrado (NOTFND).', 'red');
        if (act === 'I') return show('VIEW', '', rec);
        if (act === 'U') return show('UPD', '', rec);
        if (act === 'D') return show('DEL', '', rec);
      }

      if (ca.screen === 'ADD' && ctx.aid === 'ENTER') {
        if (!f.NAME) return show('ADD', 'El nombre es obligatorio.', null, ca.rec);
        var ok = ctx.write('CUSTFILE', ca.rec.CID, {
          CID: ca.rec.CID, NAME: f.NAME, CITY: f.CITY || '', BAL: f.BAL || '0.00'
        });
        if (!ok) return show('MENU', 'DFHFC0014 Cliente ' + ca.rec.CID + ' ya existe (DUPREC).', 'red');
        return show('MENU', 'Cliente ' + ca.rec.CID + ' creado correctamente.', 'bright');
      }

      if (ca.screen === 'UPD' && ctx.aid === 'ENTER') {
        var okU = ctx.rewrite('CUSTFILE', ca.rec.CID, {
          CID: ca.rec.CID, NAME: f.NAME || ca.rec.NAME,
          CITY: f.CITY || '', BAL: f.BAL || '0.00'
        });
        return show('MENU', okU ? 'Cliente ' + ca.rec.CID + ' actualizado.'
                                : 'No se pudo actualizar.', okU ? 'bright' : 'red');
      }

      if (ca.screen === 'DEL' && ctx.aid === 'ENTER') {
        var okD = ctx.delete('CUSTFILE', ca.rec.CID);
        return show('MENU', okD ? 'Cliente ' + ca.rec.CID + ' eliminado.'
                                : 'No se pudo eliminar.', okD ? 'bright' : 'red');
      }

      if (ca.screen === 'BRWS') return show('MENU', '');

      return show('MENU', '');

      /* ---- render de pantallas ---- */
      function browse() {
        var list = ctx.browse('CUSTFILE');
        ctx.sendMap(function (t, B) {
          B.header(t, 'CUST', 'CLIENTES - LISTADO');
          t.write(4, 4, 'NUM     NOMBRE                        CIUDAD            SALDO', 'cyan');
          t.write(5, 4, new Array(73).join('-'), 'dim');
          for (var i = 0; i < list.length && i < 14; i++) {
            var r = list[i];
            t.write(6 + i, 4,
              B.pad(r.CID,8) + B.pad(r.NAME,30) + B.pad(r.CITY,18) +
              B.pad(r.BAL,10), 'bright');
          }
          B.message(t, list.length + ' registro(s) en CUSTFILE (EXEC CICS STARTBR/READNEXT).');
          B.pfline(t, 'PF3=Volver al menú   CLEAR=Salir');
        });
        ctx.returnTransid('CUST', { screen: 'BRWS' });
      }

      function show(screen, msg, a3, a4) {
        var msgCls = (typeof a3 === 'string' && a3) ? a3 : 'amber';
        var rec = (a3 && typeof a3 === 'object') ? a3
                : (a4 && typeof a4 === 'object') ? a4 : {};
        ctx.sendMap(function (t, B) {
          B.header(t, 'CUST', 'MANTENIMIENTO DE CLIENTES');
          if (screen === 'MENU') {
            t.write(6, 14, 'Acción (A=Alta I=Consulta U=Modif D=Baja B=Listar):', 'cyan');
            t.field({ name: 'ACT', row: 6, col: 66, length: 1, cls: 'bright' });
            t.write(8, 14, 'Nº de cliente . . . . . . . . . . . . . . . . . :', 'cyan');
            t.field({ name: 'CID', row: 8, col: 64, length: 6, cls: 'bright' });
            t.write(12, 14, 'Datos de demostración precargados en el fichero', 'dim');
            t.write(13, 14, 'VSAM KSDS  CUSTFILE  (clave = nº de cliente).', 'dim');
            t.setCursorField('ACT');
          } else {
            var prot = (screen === 'VIEW' || screen === 'DEL');
            t.write(5, 14, 'Nº cliente :', 'cyan');
            t.write(5, 28, B.pad(rec.CID, 8), 'amber');
            t.write(7, 14, 'Nombre . . :', 'cyan');
            t.write(9, 14, 'Ciudad . . :', 'cyan');
            t.write(11, 14, 'Saldo. . . :', 'cyan');
            if (prot) {
              t.write(7, 28, B.pad(rec.NAME, 30), 'bright');
              t.write(9, 28, B.pad(rec.CITY, 24), 'bright');
              t.write(11, 28, B.pad(rec.BAL, 14), 'bright');
            } else {
              t.field({ name: 'NAME', row: 7,  col: 28, length: 30, value: rec.NAME });
              t.field({ name: 'CITY', row: 9,  col: 28, length: 24, value: rec.CITY });
              t.field({ name: 'BAL',  row: 11, col: 28, length: 14, value: rec.BAL || '0.00' });
              t.setCursorField('NAME');
            }
            var titles = { ADD:'ALTA', VIEW:'CONSULTA', UPD:'MODIFICACION', DEL:'BAJA' };
            B.center(t, 3, '*** ' + titles[screen] + ' ***', 'white');
          }
          B.message(t, msg || ({
            MENU:'Seleccione una operación.',
            ADD:'Introduzca los datos y pulse ENTER para grabar.',
            VIEW:'Datos del cliente.',
            UPD:'Modifique los campos y pulse ENTER.',
            DEL:'Pulse ENTER para confirmar la BAJA.'
          }[screen]), msg ? msgCls : 'amber');
          B.pfline(t, screen === 'MENU'
            ? 'ENTER=Ejecutar   PF3=Menú principal   CLEAR=Salir'
            : 'ENTER=Confirmar   PF3=Volver   CLEAR=Salir');
        });
        ctx.returnTransid('CUST', { screen: screen, rec: rec });
      }
    }, 'Mantenimiento de clientes (VSAM)');

    /* ============ CEMT : Terminal maestro ============ */
    region.defineProgram('DFHEMTP', function (ctx) {
      if (ctx.aid === 'PF3' || ctx.aid === 'CLEAR') return ctx.return();
      var cmd = ((ctx.receiveMap().CMD) || '').trim().toUpperCase();
      var out = [];
      if (cmd) out = cemt(cmd);
      ctx.sendMap(function (t, B) {
        B.header(t, 'CEMT', 'TERMINAL MAESTRO');
        t.write(3, 0, 'CEMT ', 'cyan');
        t.field({ name: 'CMD', row: 3, col: 5, length: 70, cls: 'bright' });
        t.setCursorField('CMD');
        t.write(5, 0, new Array(81).join('-'), 'dim');
        var lines = out.length ? out : [
          'Ejemplos:',
          '  CEMT I TASK            Tareas activas',
          '  CEMT I TRAN            Transacciones (PCT)',
          '  CEMT I PROGRAM         Programas (PPT)',
          '  CEMT I FILE            Ficheros (FCT)',
          '  CEMT I TERMINAL        Terminales',
          '  CEMT SET FILE(CUSTFILE) CLOSED|OPEN',
          '  CEMT PERFORM STATISTICS'
        ];
        for (var i = 0; i < lines.length && i < 15; i++)
          t.write(6 + i, 0, lines[i], i < out.length ? 'bright' : 'dim');
        B.message(t, 'DFHEM Escriba un comando CEMT y pulse ENTER.');
        B.pfline(t, 'ENTER=Ejecutar   PF3=Salir');
      });
      ctx.returnTransid('CEMT');

      function cemt(c) {
        var parts = c.split(/\s+/);
        var verb = parts[0] === 'CEMT' ? parts[1] : parts[0];
        var what = parts[0] === 'CEMT' ? parts[2] : parts[1];
        var rest = parts.slice(parts[0] === 'CEMT' ? 3 : 2).join(' ');
        if (verb === 'I' || verb === 'INQUIRE') {
          if (/TASK/.test(what)) {
            var ks = Object.keys(region.tasks);
            return ks.length ? ks.map(function (k) {
              var tk = region.tasks[k];
              return ' Tas(' + tk.taskn + ') Tra(' + tk.tranid + ') Sus Nor';
            }) : [' No hay tareas de usuario activas.'];
          }
          if (/TRAN/.test(what))
            return Object.keys(region.pct).sort().map(function (x) {
              return ' Tra(' + x + ') Pro(' + region.pct[x].program + ') Ena';
            });
          if (/PROG/.test(what))
            return Object.keys(region.ppt).sort().map(function (x) {
              return ' Pro(' + x + ') Use(' + region.ppt[x].uses + ') Ena';
            });
          if (/FIL/.test(what))
            return Object.keys(region.fct).map(function (x) {
              var fl = region.fct[x];
              return ' Fil(' + x + ') ' + (fl.open ? 'Ope' : 'Clo') +
                     ' ' + (fl.enabled ? 'Ena' : 'Dis') +
                     ' Rec(' + Object.keys(fl.records).length + ')';
            });
          if (/TERM/.test(what))
            return [' Ter(T001) Tti Ins Ace  Usuario: ' + ctx.currentUser()];
          return [' DFHEM Recurso no soportado: ' + what];
        }
        if (verb === 'SET') {
          var m = rest.match(/(CLOSED|OPEN|DISABLED|ENABLED)/);
          var fn = (what && what.match(/FILE\(([^)]+)\)/)) ||
                   (rest.match(/\(([^)]+)\)/));
          if (/FIL/.test(what) && fn) {
            var file = region.fct[fn[1].toUpperCase()];
            if (!file) return [' DFHEM Fichero no encontrado.'];
            if (m && m[1] === 'CLOSED')  file.open = false;
            if (m && m[1] === 'OPEN')    file.open = true;
            if (m && m[1] === 'DISABLED')file.enabled = false;
            if (m && m[1] === 'ENABLED') file.enabled = true;
            return [' Fil(' + file.name + ') ' + (file.open ? 'Ope' : 'Clo') +
                    ' ' + (file.enabled ? 'Ena' : 'Dis') + '  RESPONSE: NORMAL'];
          }
          return [' DFHEM Use: CEMT SET FILE(nombre) CLOSED|OPEN'];
        }
        if (verb === 'PERFORM' || /STAT/.test(c)) {
          return [' Estadísticas:',
            '  Transacciones: ' + region.stats.transactions,
            '  E/S ficheros : ' + region.stats.fileIO,
            '  ABENDs       : ' + region.stats.abends];
        }
        return [' DFHEM1001 Comando no reconocido.'];
      }
    }, 'CEMT - Master terminal');

    /* ============ CECI : Int&eacute;rprete de comandos ============ */
    region.defineProgram('DFHECIP', function (ctx) {
      if (ctx.aid === 'PF3' || ctx.aid === 'CLEAR') return ctx.return();
      var cmd = ((ctx.receiveMap().CMD) || '').trim();
      var out = cmd ? ceci(cmd) : null;
      ctx.sendMap(function (t, B) {
        B.header(t, 'CECI', 'INTERPRETE DE COMANDOS');
        t.write(3, 0, 'EXEC CICS ', 'cyan');
        t.field({ name: 'CMD', row: 3, col: 10, length: 68, cls: 'bright' });
        t.setCursorField('CMD');
        t.write(5, 0, new Array(81).join('-'), 'dim');
        var lines = out || [
          'Comandos soportados (subconjunto):',
          '  ASKTIME',
          '  WRITEQ TS QUEUE(nombre) FROM(texto)',
          '  READQ  TS QUEUE(nombre) ITEM(n)',
          '  DELETEQ TS QUEUE(nombre)',
          '  READ   FILE(CUSTFILE) RIDFLD(numero)',
          '  INQUIRE SYSTEM'
        ];
        for (var i = 0; i < lines.length && i < 15; i++)
          t.write(6 + i, 0, lines[i], out ? 'bright' : 'dim');
        B.message(t, 'DFHAC2001 Escriba un comando y pulse ENTER.');
        B.pfline(t, 'ENTER=Ejecutar   PF3=Salir');
      });
      ctx.returnTransid('CECI');

      function arg(s, kw) {
        var m = s.match(new RegExp(kw + '\\(([^)]*)\\)', 'i'));
        return m ? m[1] : null;
      }
      function ceci(s) {
        var u = s.toUpperCase();
        try {
          if (/^ASKTIME/.test(u)) {
            var ft = ctx.formatTime();
            return [' RESPONSE: NORMAL', ' ABSTIME = ' + ft.date + ' ' + ft.time];
          }
          if (/^WRITEQ\s+TS/.test(u)) {
            var q = arg(s,'QUEUE'), v = arg(s,'FROM');
            var n = ctx.writeq(q || 'CECIQ', v || '');
            return [' RESPONSE: NORMAL', ' ITEM(' + n + ') escrito en cola ' + (q||'CECIQ')];
          }
          if (/^READQ\s+TS/.test(u)) {
            var q2 = arg(s,'QUEUE'), it = parseInt(arg(s,'ITEM'),10) || null;
            var d = ctx.readq(q2 || 'CECIQ', it);
            return ctx.eib.eibresp === RESP.NORMAL
              ? [' RESPONSE: NORMAL', ' DATA = ' + d]
              : [' RESPONSE: QIDERR/ITEMERR (EIBRESP=' + ctx.eib.eibresp + ')'];
          }
          if (/^DELETEQ\s+TS/.test(u)) {
            ctx.deleteq(arg(s,'QUEUE') || 'CECIQ');
            return [' RESPONSE: NORMAL', ' Cola eliminada.'];
          }
          if (/^READ\s+FILE/.test(u)) {
            var fl = arg(s,'FILE'), k = arg(s,'RIDFLD');
            var r = ctx.read(fl, k);
            return r ? [' RESPONSE: NORMAL', ' ' + JSON.stringify(r)]
                     : [' RESPONSE: NOTFND (EIBRESP=13)'];
          }
          if (/^INQUIRE\s+SYSTEM/.test(u)) {
            return [' RESPONSE: NORMAL',
              ' APPLID = ' + region.applid,
              ' TASKS  = ' + region.stats.transactions];
          }
          return [' DFHAC2001 Comando no soportado por el intérprete.'];
        } catch (e) {
          if (e instanceof global.AbendSignal)
            return [' RESPONSE: ABEND ' + e.code + '  ' + e.msg];
          return [' RESPONSE: ERROR  ' + (e && e.message)];
        }
      }
    }, 'CECI - Command interpreter');

    /* ---------------- PCT (Program Control Table) ---------------- */
    region.defineTransaction('HELO', 'DFHHELLO', 'Hola Mundo');
    region.defineTransaction('CTIM', 'DFHCLOCK', 'Reloj');
    region.defineTransaction('CESN', 'DFHSNP',  'Sign-on');
    region.defineTransaction('CESF', 'DFHSFP',  'Sign-off');
    region.defineTransaction('CMNU', 'DFHMENU', 'Menú principal');
    region.defineTransaction('CESL', 'DFHABOUT','Estado región');
    region.defineTransaction('CUST', 'DFHCUST', 'Mantenimiento clientes');
    region.defineTransaction('CEMT', 'DFHEMTP', 'Terminal maestro');
    region.defineTransaction('CECI', 'DFHECIP', 'Intérprete comandos');

    /* ---------------- FCT (File Control Table) ---------------- */
    var custFile = region.defineFile('CUSTFILE', { keyName: 'CID' });
    custFile.seed([
      { CID: '000001', NAME: 'INDUSTRIAS ACME S.A.',     CITY: 'MADRID',    BAL: '15230.50' },
      { CID: '000002', NAME: 'LOGISTICA DEL NORTE SL',   CITY: 'BILBAO',    BAL: '  842.00' },
      { CID: '000003', NAME: 'COMERCIAL MEDITERRANEO',   CITY: 'VALENCIA',  BAL: ' 9981.75' },
      { CID: '000004', NAME: 'TECNOLOGIAS GLOBALES SA',  CITY: 'SEVILLA',   BAL: '47120.00' },
      { CID: '000005', NAME: 'DISTRIBUCIONES SUR SL',    CITY: 'MALAGA',    BAL: '  -55.20' }
    ]);
  }

  global.installPrograms = installPrograms;
})(window);
