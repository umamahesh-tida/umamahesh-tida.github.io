/* The site router calls this on chapter entry, including deep links and history navigation. */
(() => {
  const host = document.getElementById('domain-figure-browser');
  const catalog = window.domainModelsCatalog;
  if (!host || !catalog) return;

  let reveal;
  window.showDomainFigureBrowser = anchor => {
    if (!reveal) reveal = initialize();
    reveal(anchor);
  };

  function initialize() {
    const {rows, kinds, roles} = catalog;
    const chapter = host.closest('.part');
    const originalFigures = [...chapter.querySelectorAll('figure[aria-labelledby]')];
    if (originalFigures.length !== rows.length ||
        originalFigures.some((f, i) => f.getAttribute('aria-labelledby') !== rows[i].anchor)) {
      return () => {}; // The original illustrated chapter remains available.
    }

    host.innerHTML = `<nav class="dm-views" aria-label="Domain Models browser views">
      <button type="button" data-view="browse">Browse figures</button>
      <button type="button" data-view="catalog">All filter items</button>
      <button type="button" data-view="index">Figure index</button></nav>
      <div data-panel="browse"><p class="dm-help">Choose a dataset, design task, training method or base model to filter the figures.</p>
      <div class="dm-filters"></div><div class="dm-selection" hidden></div>
      <div class="dm-nav"><p class="dm-count" aria-live="polite"></p><div class="dm-tools">
      <button type="button" data-action="prev">← Previous</button><button type="button" data-action="next">Next →</button>
      </div></div>
      <label class="dm-position">Scroll figures <input type="range" min="1" step="1" aria-label="Scroll through matching figures"></label>
      <div class="dm-gallery" tabindex="0" role="region" aria-label="Scrollable Domain Models figures"></div></div>
      <div data-panel="catalog" hidden><p class="dm-help">Counts refer to the full collection. Choose an item to browse its matching figures. Each study also has its own data record.</p><div class="dm-catalog"></div></div>
      <div data-panel="index" hidden><label>Search the figure index <input class="dm-search dm-index-search" type="search" placeholder="Study, dataset, method or model"></label>
      <div class="dm-index-count" aria-live="polite"></div><div class="dm-ledger"><table><thead><tr><th>Figure</th><th>Dataset or study data</th><th>Design task</th><th>Training method or strategy</th><th>Base model or architecture</th></tr></thead><tbody></tbody></table></div></div>`;

    const find = selector => host.querySelector(selector);
    const gallery = find('.dm-gallery');
    const slider = find('.dm-position input');
    const labels = ['Dataset', 'Design task', 'Training method', 'Base model'];
    const choices = labels.map(() => new Map());
    const chosen = labels.map(() => null);
    const targetRows = new Map();
    let matches = rows, page = 0, active = null, view = 'browse', pendingScroll = 0;
    const priority = ['VerilogEval family', 'RTLLM family', 'RTLCoder training data', 'Verilog only · generation or completion', 'VHDL only · HDL generation', 'Verilog with PPA · generation or rewrite', 'Supervised fine-tuning / target prediction', 'GRPO', 'Ensemble, expert routing or merging', 'Qwen / CodeQwen family'];

    function node(tag, text, className) {
      const el = document.createElement(tag);
      if (text !== undefined) el.textContent = text;
      if (className) el.className = className;
      return el;
    }
    function button(label, action, className) {
      const el = node('button', label, className);
      el.type = 'button';
      el.addEventListener('click', action);
      return el;
    }
    function methodGroup(label) {
      if (/Multi-agent|Ensemble|routing \/|merging|Prompting|Retrieval-augmented/.test(label)) return 'Model combination and inference';
      if (/adapter|LoRA|Weight or activation/.test(label)) return 'Parameter updates';
      if (/GRPO|PPO|DAPO|REINFORCE|CDPO|PAPO|GSPO|Other policy|Q-learning/.test(label)) return 'Reinforcement learning';
      if (/preference|Preference|KTO|SimPO|D-ORPO/.test(label)) return 'Preference optimization';
      return 'Learning and selection';
    }

    rows.forEach((r, i) => {
      const figure = originalFigures[i], heading = document.getElementById(r.anchor);
      const groups = [
        [...r.dataset.map(v => [v, kinds[v]]), [r.study, 'Study data · one record per figure']],
        r.task.map(v => [v, 'Task and output']),
        r.method.map(v => [v, methodGroup(v)]),
        [...r.base.map(v => [v, 'Families and architectures']), ...r.ck.map(v => [v, 'Named checkpoints and components'])]
      ];
      r.keys = groups.map((set, level) => set.map(([label, group]) => {
        const key = group + '|' + label;
        if (!choices[level].has(key)) choices[level].set(key, {key, label, group, count: 0});
        choices[level].get(key).count++;
        return key;
      }));
      r.card = node('article', undefined, 'dm-card');
      r.card.hidden = true;
      r.card.append(node('small', 'FIGURE ' + String(r.id).padStart(3,'0') + ' / ' + rows.length, 'dm-number'));
      targetRows.set(r.anchor, r);
      r.card.append(heading, figure);
      const notes = node('details');
      notes.append(node('summary','Data, training and classification'));
      notes.addEventListener('toggle', () => {
        if (!notes.open || notes.children.length > 1) return;
        for (const [name, value] of [
          ['Study data',r.study],['Data description',r.data],['Named collections',r.dataset.join(' · ')],
          ['Design task',r.task.join(' · ')],['Training method or strategy',r.method.join(' · ')],
          ['Model', [...r.base,...r.ck].join(' · ')],['Training evidence',r.training]
        ]) {
          if (!value) continue;
          const p = node('p');
          p.append(node('strong',name + ' · '), value);
          notes.append(p);
        }
        for (const name of r.dataset) {
          const role = roles[r.id + '|' + name];
          if (role) notes.append(node('p', name + ' · ' + role));
        }
        const transcript = node('details');
        transcript.append(node('summary','Read all panel text'),node('div',r.text,'dm-panel-text'));
        notes.append(transcript);
      });
      r.card.append(notes);
      gallery.append(r.card);
    });

    function subset(level) {
      return rows.filter(r => chosen.slice(0, level).every((key,j) => !key || r.keys[j].includes(key)));
    }
    function available(level, entries) {
      const count = new Map();
      for (const r of entries) for (const key of r.keys[level]) count.set(key,(count.get(key)||0)+1);
      return [...count].map(([key,n]) => ({...choices[level].get(key),count:n}))
        .sort((a,b) => b.count-a.count || a.label.localeCompare(b.label));
    }
    const filters = find('.dm-filters');
    function renderFilters(start) {
      labels.forEach((label, level) => {
        if (level < start) return;
        const entries = subset(level);
        const items = available(level, entries);
        const rank = item => priority.includes(item.label) ? priority.indexOf(item.label) : priority.length;
        items.sort((a,b) => rank(a) - rank(b));
        const allLabels = ['All datasets', 'All design tasks', 'All training methods', 'All base models'];
        const field = node('label', undefined, 'dm-level');
        const select = node('select');
        select.append(new Option(allLabels[level], ''));
        const groups = new Map();
        for (const item of items) {
          if (!groups.has(item.group)) {
            const group = node('optgroup');
            group.label = item.group;
            groups.set(item.group, group);
            select.append(group);
          }
          groups.get(item.group).append(new Option(item.label + ' (' + item.count + ')', item.key));
        }
        if (!items.some(item => item.key === chosen[level])) chosen[level] = null;
        select.value = chosen[level] || '';
        select.addEventListener('change', () => {
          chosen[level] = select.value || null;
          refresh(false, level + 1);
        });
        field.append(node('span', label), select);
        if (filters.children[level]) filters.children[level].replaceWith(field);
        else filters.append(field);
      });
      const summary = find('.dm-selection');
      summary.replaceChildren();
      const selections = chosen.flatMap((v,i) => v ? [choices[i].get(v).label] : []);
      summary.hidden = !selections.length;
      if (selections.length) summary.append(selections.join(' › '),button('Clear all',() => {chosen.fill(null); refresh();}));
    }
    function clearFigureHash() {
      if (targetRows.has(location.hash.slice(1))) history.replaceState(history.state,'','#domain-models');
    }
    function refresh(keepHash = false, firstFilter = 0) {
      if (!keepHash) clearFigureHash();
      renderFilters(firstFilter);
      matches = subset(4);
      const pages = matches.length;
      gallery.style.setProperty('--dm-pages',String(Math.max(1,pages)));
      gallery.querySelectorAll('.dm-stop').forEach(m => m.remove());
      for (let i=0; i<pages; i++) {
        const stop = node('span',undefined,'dm-stop');
        stop.style.gridColumn = String(i+1);
        stop.setAttribute('aria-hidden','true');
        gallery.append(stop);
      }
      slider.max = String(Math.max(1,pages));
      slider.disabled = pages<2;
      displayPage(0,true);
    }

    function displayPage(next, align) {
      cancelAnimationFrame(pendingScroll);
      page = Math.max(0, Math.min(next, matches.length - 1));
      const current = matches[page];
      if (active && active !== current) active.card.hidden = true;
      if (current) {
        current.card.style.gridColumn = String(page + 1);
        current.card.hidden = false;
      }
      active = current;
      find('.dm-count').textContent = current ? 'Figure ' + (page + 1) + ' of ' + matches.length : 'No matching figures';
      find('[data-action=prev]').disabled = page===0;
      find('[data-action=next]').disabled = page + 1 >= matches.length;
      slider.value = String(page+1);
      slider.setAttribute('aria-valuetext',find('.dm-count').textContent);
      if (align && gallery.clientWidth) gallery.scrollLeft = page * gallery.clientWidth;
    }
    function go(i) {
      if (!matches.length) return;
      clearFigureHash();
      displayPage(i,true);
    }
    slider.addEventListener('input',()=>go(slider.valueAsNumber-1));
    find('[data-action=prev]').onclick=()=>go(page-1);
    find('[data-action=next]').onclick=()=>go(page+1);
    gallery.addEventListener('scroll',()=>{
      cancelAnimationFrame(pendingScroll);
      pendingScroll = requestAnimationFrame(()=>{
        if (!gallery.clientWidth) return;
        const next = Math.round(gallery.scrollLeft/gallery.clientWidth);
        if (next!==page) { clearFigureHash(); displayPage(next,false); }
      });
    }, {passive:true});
    gallery.addEventListener('keydown',event=>{
      if (event.target!==gallery) return;
      const positions={ArrowLeft:page-1,ArrowRight:page+1,Home:0,End:matches.length-1};
      if (event.key in positions) {event.preventDefault();go(positions[event.key]);}
    });
    // Keep the current figure aligned when the sidebar, chapter or viewport changes width.
    let lastWidth = 0;
    new ResizeObserver(()=>{
      const width = gallery.clientWidth;
      if (width && width!==lastWidth) gallery.scrollLeft = page*width;
      lastWidth = width;
    }).observe(gallery);

    function groupedOptions(list, items, pick, expandable) {
      const groups = new Map();
      for (const item of items) {
        if (!groups.has(item.group)) groups.set(item.group,[]);
        groups.get(item.group).push(item);
      }
      const names = [...groups.keys()].sort((a,b)=> Number(a.startsWith('Study data'))-Number(b.startsWith('Study data')) || a.localeCompare(b));
      for (const name of names) {
        const bucket = groups.get(name).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
        const box = node(expandable?'details':'div');
        box.append(node(expandable?'summary':'strong',name + ' (' + bucket.length + ')'));
        const options = node('div',undefined,expandable?'dm-option-list':'');
        for (const item of bucket) {
          const b = button(item.label,()=>pick(item.key),'dm-option');
          b.append(node('small',String(item.count)));
          options.append(b);
        }
        box.append(options);
        list.append(box);
      }
    }
    function drawCatalog() {
      const container = find('.dm-catalog');
      if (container.children.length) return;
      labels.forEach((label,i)=>{
        const box = node('div');
        box.append(node('h3',(i+1)+'. '+label));
        groupedOptions(box,[...choices[i].values()],key=>{
          chosen.fill(null);chosen[i]=key;switchView('browse');refresh();
        },true);
        container.append(box);
      });
    }
    function drawIndex() {
      const q = find('.dm-index-search').value.trim().toLowerCase();
      const entries=rows.filter(r=>(String(r.id).padStart(3,'0')+' '+r.title+' '+r.keys.flat().join(' ')).toLowerCase().includes(q));
      find('.dm-index-count').textContent=entries.length+' of '+rows.length+' figures';
      const body=find('tbody');
      body.replaceChildren(...entries.map(r=>{
        const tr=node('tr'), td=node('td');
        const a=node('a',String(r.id).padStart(3,'0')+' · '+r.title);
        a.href='#'+r.anchor;
        a.dataset.jump=''; a.dataset.anchor=r.anchor; a.dataset.sid='domain-models';
        td.append(a);tr.append(td);
        for (const field of [[r.study,...r.dataset],r.task,r.method,[...r.base,...r.ck]]) tr.append(node('td',field.join(' · ')));
        return tr;
      }));
    }
    find('.dm-index-search').oninput=drawIndex;
    function switchView(next) {
      view=next;
      host.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==view);
      host.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
      if (view==='catalog') drawCatalog();
      if (view==='index') drawIndex();
      if (view==='browse' && gallery.clientWidth) gallery.scrollLeft=page*gallery.clientWidth;
    }
    host.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{clearFigureHash();switchView(b.dataset.view);});
    host.hidden=false;
    switchView('browse');
    refresh(true);
    return anchor => {
      const row = targetRows.get(anchor);
      if (!row) return;
      switchView('browse');
      if (!matches.includes(row)) {chosen.fill(null); refresh(true);}
      const i = matches.indexOf(row);
      displayPage(i,true);
    };
  }
})();
