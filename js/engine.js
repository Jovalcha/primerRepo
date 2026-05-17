/* engine.js - N&uacute;cleo del CICS Transaction Server (simulado)
 *
 * Reproduce, de forma did&aacute;ctica, los servicios principales de un region
 * CICS:
 *
 *   - PCT  Program Control Table     (TRANID -> programa)
 *   - PPT  Processing Program Table  (programa -> rutina)
 *   - FCT  File Control Table        (ficheros VSAM KSDS en memoria)
 *   - TSQ  Temporary Storage Queues
 *   - KCP  Task / Transaction Manager (modelo pseudoconversacional)
 *   - EIB  Exec Interface Block      (estado por tarea)
 *
 * Los programas de aplicaci&oacute;n usan la API EXEC CICS expuesta por el
 * objeto Context (link, xctl, return transid, read/write/rewrite/delete,
 * writeq/readq ts, sendMap, receiveMap, abend, asktime ...).
 */
(function (global) {
  'use strict';

  /* -------- RESP codes EXEC CICS -------- */
  var RESP = {
    NORMAL: 0, ERROR: 1, NOTFND: 13, DUPREC: 14, DUPKEY: 15,
    INVREQ: 16, NOTOPEN: 19, ENDFILE: 20, ILLOGIC: 21,
    LENGERR: 22, QIDERR: 44, ITEMERR: 26, NOSPACE: 18, PGMIDERR: 27
  };

  /* ---------------- VSAM KSDS (fichero indexado) ---------------- */
  function VsamFile(name, opts) {
    opts = opts || {};
    this.name = name;
    this.open = true;
    this.enabled = true;
    this.records = {};                 // clave -> objeto registro
    this.keyName = opts.keyName || 'KEY';
    this._persistKey = 'cicssim.file.' + name;
    this._load();
  }
  VsamFile.prototype._load = function () {
    try {
      var raw = global.localStorage && localStorage.getItem(this._persistKey);
      if (raw) this.records = JSON.parse(raw);
    } catch (e) { /* sin persistencia */ }
  };
  VsamFile.prototype._save = function () {
    try {
      if (global.localStorage)
        localStorage.setItem(this._persistKey, JSON.stringify(this.records));
    } catch (e) { /* ignora cuota */ }
  };
  VsamFile.prototype.seed = function (arr) {
    if (Object.keys(this.records).length) return;     // ya hay datos
    for (var i = 0; i < arr.length; i++)
      this.records[arr[i][this.keyName]] = arr[i];
    this._save();
  };

  /* ---------------- Region CICS ---------------- */
  function CicsRegion() {
    this.applid = 'CICSSIM1';
    this.pct = {};            // tranid -> { program, desc }
    this.ppt = {};            // program -> { run(ctx), desc }
    this.fct = {};            // file -> VsamFile
    this.tsq = {};            // queue -> [items]
    this.tdq = { CSML: [], CSSL: [] };
    this.taskSeq = 1;
    this.tasks = {};          // taskn -> info
    this.startTime = new Date();
    this.stats = { transactions: 0, abends: 0, fileIO: 0 };
    this.users = { CICSUSER: 'CICS', OPERATOR: 'SYS1', ADMIN: 'ADMIN' };
    this.terminals = {};      // termid -> estado pseudoconversacional
  }

  CicsRegion.prototype.defineTransaction = function (tranid, program, desc) {
    this.pct[tranid.toUpperCase()] = { program: program, desc: desc || '' };
  };
  CicsRegion.prototype.defineProgram = function (name, run, desc) {
    this.ppt[name.toUpperCase()] = { run: run, desc: desc || '', uses: 0 };
  };
  CicsRegion.prototype.defineFile = function (name, opts) {
    var f = new VsamFile(name.toUpperCase(), opts);
    this.fct[name.toUpperCase()] = f;
    return f;
  };

  /* ---------------- EIB (Exec Interface Block) ---------------- */
  function makeEIB(region, tranid, termid, taskn) {
    var now = new Date();
    return {
      eibaid:   'ENTER',
      eibcalen: 0,
      eibtrnid: tranid,
      eibtrmid: termid,
      eibtaskn: taskn,
      eibdate:  now,
      eibtime:  now,
      eibresp:  0,
      eibresp2: 0,
      eibfn:    '',
      eibcposn: 0
    };
  }

  /* ---------------- Excepciones de control de flujo ---------------- */
  function FlowSignal(kind, payload) { this.kind = kind; this.payload = payload; }
  function AbendSignal(code, msg) { this.code = code; this.msg = msg || ''; }
  global.AbendSignal = AbendSignal;

  /* ---------------- Context: API EXEC CICS ---------------- */
  function Context(region, term, task) {
    this.region = region;
    this.term = term;
    this.task = task;
    this.eib = task.eib;
    this.commarea = task.commarea || null;
    this.aid = task.aid || 'ENTER';
    this._mapShown = false;
  }

  /* --- Terminal services --- */
  Context.prototype.clearScreen = function () { this.term.clear(); };

  Context.prototype.sendMap = function (renderFn) {
    this.term.clear();
    renderFn(this.term, BMS);
    this._mapShown = true;
    this.term.render();
  };

  Context.prototype.sendText = function (lines, cls) {
    this.term.clear();
    lines = Array.isArray(lines) ? lines : [lines];
    for (var i = 0; i < lines.length && i < 24; i++)
      this.term.write(i, 0, lines[i], cls || '');
    this.term.render();
  };

  Context.prototype.receiveMap = function () { return this.task.inputFields || {}; };

  /* --- File control (VSAM) --- */
  Context.prototype._file = function (name) {
    var f = this.region.fct[name.toUpperCase()];
    if (!f) { this.eib.eibresp = RESP.NOTOPEN; throw new FlowSignal('resp'); }
    if (!f.open || !f.enabled) { this.eib.eibresp = RESP.NOTOPEN; throw new FlowSignal('resp'); }
    return f;
  };
  Context.prototype.read = function (name, key) {
    var f = this._file(name); this.region.stats.fileIO++;
    var rec = f.records[String(key)];
    if (!rec) { this.eib.eibresp = RESP.NOTFND; return null; }
    this.eib.eibresp = RESP.NORMAL;
    return JSON.parse(JSON.stringify(rec));
  };
  Context.prototype.write = function (name, key, rec) {
    var f = this._file(name); this.region.stats.fileIO++;
    if (f.records[String(key)]) { this.eib.eibresp = RESP.DUPREC; return false; }
    f.records[String(key)] = rec; f._save();
    this.eib.eibresp = RESP.NORMAL; return true;
  };
  Context.prototype.rewrite = function (name, key, rec) {
    var f = this._file(name); this.region.stats.fileIO++;
    if (!f.records[String(key)]) { this.eib.eibresp = RESP.NOTFND; return false; }
    f.records[String(key)] = rec; f._save();
    this.eib.eibresp = RESP.NORMAL; return true;
  };
  Context.prototype.delete = function (name, key) {
    var f = this._file(name); this.region.stats.fileIO++;
    if (!f.records[String(key)]) { this.eib.eibresp = RESP.NOTFND; return false; }
    delete f.records[String(key)]; f._save();
    this.eib.eibresp = RESP.NORMAL; return true;
  };
  Context.prototype.browse = function (name) {
    var f = this._file(name);
    return Object.keys(f.records).sort().map(function (k) { return f.records[k]; });
  };

  /* --- Temporary Storage --- */
  Context.prototype.writeq = function (q, item) {
    if (!this.region.tsq[q]) this.region.tsq[q] = [];
    this.region.tsq[q].push(item);
    this.eib.eibresp = RESP.NORMAL;
    return this.region.tsq[q].length;
  };
  Context.prototype.readq = function (q, itemNo) {
    var arr = this.region.tsq[q];
    if (!arr) { this.eib.eibresp = RESP.QIDERR; return null; }
    var idx = (itemNo ? itemNo : arr.length) - 1;
    if (idx < 0 || idx >= arr.length) { this.eib.eibresp = RESP.ITEMERR; return null; }
    this.eib.eibresp = RESP.NORMAL;
    return arr[idx];
  };
  Context.prototype.deleteq = function (q) {
    delete this.region.tsq[q];
    this.eib.eibresp = RESP.NORMAL;
  };

  /* --- Program control --- */
  Context.prototype.link = function (program, commarea) {
    var p = this.region.ppt[program.toUpperCase()];
    if (!p) { this.eib.eibresp = RESP.PGMIDERR; throw new AbendSignal('APCT', 'Programa ' + program + ' no encontrado'); }
    p.uses++;
    var saved = this.commarea;
    this.commarea = commarea || null;
    this.eib.eibcalen = this.commarea ? 1 : 0;
    p.run(this);
    var result = this.commarea;
    this.commarea = saved;
    return result;
  };
  Context.prototype.xctl = function (program, commarea) {
    var p = this.region.ppt[program.toUpperCase()];
    if (!p) throw new AbendSignal('APCT', 'Programa ' + program + ' no encontrado');
    throw new FlowSignal('xctl', { program: program, commarea: commarea });
  };
  Context.prototype.returnTransid = function (tranid, commarea) {
    throw new FlowSignal('return', { tranid: tranid || null, commarea: commarea || null });
  };
  Context.prototype.return = function () {
    throw new FlowSignal('return', { tranid: null, commarea: null });
  };

  /* --- Otros --- */
  Context.prototype.abend = function (code, msg) { throw new AbendSignal(code || 'ABND', msg); };
  Context.prototype.asktime = function () { return new Date(); };
  Context.prototype.formatTime = function (d) {
    d = d || new Date();
    function z(n){ return (n<10?'0':'')+n; }
    return {
      date: z(d.getDate())+'/'+z(d.getMonth()+1)+'/'+d.getFullYear(),
      time: z(d.getHours())+':'+z(d.getMinutes())+':'+z(d.getSeconds())
    };
  };
  Context.prototype.signon = function (user, pass) {
    var u = user.toUpperCase();
    if (this.region.users[u] && this.region.users[u] === pass) {
      this.region.terminals[this.eib.eibtrmid] = this.region.terminals[this.eib.eibtrmid] || {};
      this.region.terminals[this.eib.eibtrmid].user = u;
      return true;
    }
    return false;
  };
  Context.prototype.signoff = function () {
    var st = this.region.terminals[this.eib.eibtrmid];
    if (st) st.user = null;
  };
  Context.prototype.currentUser = function () {
    var st = this.region.terminals[this.eib.eibtrmid];
    return (st && st.user) || 'CICSUSER';
  };

  /* ---------------- Task / Transaction Manager ---------------- */
  CicsRegion.prototype.startTask = function (tranid, term, opts) {
    opts = opts || {};
    tranid = tranid.toUpperCase();
    var tx = this.pct[tranid];
    if (!tx) {
      term.clear();
      term.write(0, 0, tranid + ' ', 'red');
      term.write(0, tranid.length + 1, 'DFHAC2001 Transacción no reconocida. Pulse CLEAR.', 'red');
      term.write(2, 0, 'Transacciones: CESN CESF CMNU CUST CEMT CECI CTIM HELO CESL', 'cyan');
      term.render();
      return;
    }
    var prog = this.ppt[tx.program];
    if (!prog) {
      term.clear();
      term.write(0, 0, 'DFHAC2007 Programa ' + tx.program + ' no instalado (PGMIDERR).', 'red');
      term.render();
      return;
    }

    var taskn = this.taskSeq++;
    var eib = makeEIB(this, tranid, term.id || 'T001', taskn);
    eib.eibaid = opts.aid || 'ENTER';
    var task = {
      taskn: taskn, tranid: tranid, eib: eib,
      commarea: opts.commarea || null,
      inputFields: opts.fields || {},
      aid: opts.aid || 'ENTER'
    };
    if (task.commarea) eib.eibcalen = 1;
    this.tasks[taskn] = task;
    this.stats.transactions++;
    prog.uses++;

    var ctx = new Context(this, term, task);
    var self = this;
    try {
      prog.run(ctx);
      this._endTask(term, { tranid: null, commarea: null }, ctx._mapShown);
    } catch (sig) {
      if (sig instanceof FlowSignal) {
        if (sig.kind === 'return')      this._endTask(term, sig.payload, ctx._mapShown);
        else if (sig.kind === 'xctl')   this._xctl(term, sig.payload);
        else if (sig.kind === 'resp')   this._endTask(term, { tranid: tranid, commarea: task.commarea }, ctx._mapShown);
        else                            this._endTask(term, { tranid: null }, ctx._mapShown);
      } else if (sig instanceof AbendSignal) {
        this._abend(term, tranid, sig);
      } else {
        this._abend(term, tranid, new AbendSignal('AEXC', (sig && sig.message) || 'Error interno'));
      }
    } finally {
      delete this.tasks[taskn];
    }
  };

  CicsRegion.prototype._xctl = function (term, payload) {
    var tx = null, self = this;
    for (var t in this.pct) if (this.pct[t].program === payload.program.toUpperCase()) { tx = t; break; }
    var prog = this.ppt[payload.program.toUpperCase()];
    var task = { eib: makeEIB(this, tx || '????', term.id || 'T001', this.taskSeq++),
                 commarea: payload.commarea, inputFields: {}, aid: 'ENTER' };
    if (payload.commarea) task.eib.eibcalen = 1;
    var ctx = new Context(this, term, task);
    try {
      prog.run(ctx);
      this._endTask(term, { tranid: null }, ctx._mapShown);
    } catch (sig) {
      if (sig instanceof FlowSignal && sig.kind === 'return') this._endTask(term, sig.payload, ctx._mapShown);
      else if (sig instanceof FlowSignal && sig.kind === 'xctl') this._xctl(term, sig.payload);
      else if (sig instanceof AbendSignal) this._abend(term, tx, sig);
      else this._endTask(term, { tranid: null }, ctx._mapShown);
    }
  };

  /* Fin de tarea -> prepara el siguiente paso pseudoconversacional. */
  CicsRegion.prototype._endTask = function (term, payload, mapShown) {
    var st = this.terminals[term.id || 'T001'] || (this.terminals[term.id || 'T001'] = {});
    term.inhibit(false);
    if (payload && payload.tranid) {
      st.nextTran = payload.tranid.toUpperCase();
      st.commarea = payload.commarea || null;
    } else {
      st.nextTran = null;
      st.commarea = null;
      // RETURN sin TRANID: si el programa ya mostr&oacute; un mapa, se deja en
      // pantalla (CICS queda "entre transacciones"); CLEAR vuelve al inicio.
      if (!mapShown) this._showGoodMorning(term);
    }
  };

  CicsRegion.prototype._abend = function (term, tranid, sig) {
    this.stats.abends++;
    term.clear();
    term.write(0, 0, 'DFHAC2206 ' + this.formatStamp() +
      ' Transacción ' + tranid + ' falló con abend ' + sig.code + '.', 'red');
    term.write(2, 0, 'ABEND CODE . . . : ' + sig.code, 'amber');
    term.write(3, 0, 'PROGRAMA . . . . : ' + (this.pct[tranid] ? this.pct[tranid].program : '????'), 'amber');
    if (sig.msg) term.write(4, 0, 'DETALLE. . . . . : ' + sig.msg, 'amber');
    term.write(6, 0, 'Pulse CLEAR para continuar.', 'cyan');
    term.render();
    var st = this.terminals[term.id || 'T001'] || (this.terminals[term.id || 'T001'] = {});
    st.nextTran = null; st.commarea = null;
  };

  CicsRegion.prototype.formatStamp = function () {
    var d = new Date();
    function z(n){return (n<10?'0':'')+n;}
    return z(d.getHours())+':'+z(d.getMinutes())+':'+z(d.getSeconds());
  };

  /* Pantalla inicial "good morning" de CICS. */
  CicsRegion.prototype._showGoodMorning = function (term) {
    term.clear();
    var box = [
      '**********************************************************',
      '*                                                        *',
      '*       CICS TRANSACTION SERVER  -  SIMULADOR             *',
      '*       (compatible z/OS / IBM i estilo AS/400)           *',
      '*                                                        *',
      '**********************************************************'
    ];
    for (var i = 0; i < box.length; i++) BMS.center(term, 4 + i, box[i], 'cyan');
    BMS.center(term, 12, 'Region: ' + this.applid + '    Aplicación lista', 'bright');
    BMS.center(term, 14, 'Escriba un identificador de transacción y pulse ENTER', 'amber');
    BMS.center(term, 16, 'CESN=Iniciar sesión  CMNU=Menú  CEMT=Maestro  CECI=Intérprete', 'dim');
    BMS.center(term, 17, 'CUST=Clientes  CTIM=Reloj  HELO=Hola Mundo  CESF=Cerrar sesión', 'dim');
    term.field({ name: 'TRANID', row: 20, col: 36, length: 8, cls: 'amber' });
    term.setCursorField('TRANID');
    term.inhibit(false);
    term.render();
  };

  CicsRegion.prototype.RESP = RESP;
  global.RESP = RESP;
  global.CicsRegion = CicsRegion;
})(window);
