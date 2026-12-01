/* Dated official-source snapshot. A lead is never promoted to a race call. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const names = {DEM:'Democratic', REP:'Republican', IND:'Independent', SOC:'Socialist', LIB:'Libertarian', FAN:'For All Neighbors', UNASSIGNED:'Unassigned', OTHER:'Other'};
  const colors = {DEM:'#255c99', REP:'#b92335', IND:'#9b7416', OTHER:'#7a8491'};
  const partyClass = p => ({DEM:'dem', REP:'rep', IND:'ind'}[p] || 'other');
  const partyName = p => names[p] || p || 'No lead';
  const votes = n => Number(n).toLocaleString('en-US');
  const pct = n => n === null || n === undefined ? '—' : `${Number(n).toFixed(1)}%`;
  const chamberName = c => c === 'house' ? 'State House' : 'State Senate';
  const params = new URLSearchParams(location.search);
  const statewideOffices = {
    governor:'Governor', 'lieutenant-governor':'Lieutenant Governor',
    'secretary-of-state':'Secretary of State', 'attorney-general':'Attorney General',
    'general-treasurer':'General Treasurer', 'us-senate':'U.S. Senate'
  };
  let office = Object.hasOwn(statewideOffices, params.get('office')) ? params.get('office') : 'governor';
  let chamber = ['senate','statewide'].includes(params.get('chamber')) ? params.get('chamber') : 'house';
  let precinctView = params.get('view') === 'precincts';
  let selected = Number(params.get('district')) || null;
  let data, geometry, map, districts, request = 0;
  const raceList = () => data.races.filter(r => r.chamber === chamber);
  const statusLabel = r => r.status === 'winner' ? (r.call_source ? 'Winner · DDHQ call' : 'Winner') : r.status === 'tied' ? 'Tied' : r.status === 'no-votes' ? 'No votes reported' : r.is_unopposed ? 'Elected unopposed' : 'Leading';

  function writeUrl() {
    const url = new URL(location.href);
    url.searchParams.set('chamber', chamber);
    if (chamber === 'statewide') url.searchParams.set('office', office); else url.searchParams.delete('office');
    if (precinctView && chamber !== 'statewide') url.searchParams.set('view', 'precincts'); else url.searchParams.delete('view');
    if (selected) url.searchParams.set('district', selected); else url.searchParams.delete('district');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function renderTotals() {
    $('seatTotals').innerHTML = ['house', 'senate'].map(c => {
      const counts = data.seat_leads[c], total = c === 'house' ? 75 : 38;
      const parties = ['DEM','IND','REP', ...Object.keys(counts).filter(p => !['DEM','IND','REP'].includes(p))];
      const description = parties.map(p => `${counts[p] || 0} ${partyName(p)}`).join(', ');
      return `<article class="seat-summary"><h3>${chamberName(c)}<small>${total} seats · ${c === 'house' ? 38 : 20} for a majority</small></h3><div class="seat-counts">${parties.map(p => `<span class="${partyClass(p)}-text"><b>${counts[p] || 0}</b>${esc(p === 'UNASSIGNED' ? 'Unassigned' : partyName(p))}</span>`).join('')}</div><div class="seat-bar" style="--majority:${100 * (c === 'house' ? 38 : 20) / total}%" role="img" aria-label="Current seat leads: ${esc(description)}">${parties.filter(p => counts[p]).map(p => `<span class="${partyClass(p)}" style="width:${100 * counts[p] / total}%"></span>`).join('')}</div></article>`;
    }).join('');
  }

  function renderTable() {
    $('tableHeading').textContent = `${chamberName(chamber)} results`;
    $('resultRows').innerHTML = raceList().map(r => r.candidates.map((c, i) => {
      const leading = r.leader_name === c.name && r.leader_party === c.party;
      return `<tr class="${i === 0 ? 'race-start ' : ''}${leading ? 'leading ' : ''}${selected === r.district ? 'selected-row' : ''}">${i === 0 ? `<td rowspan="${r.candidates.length}"><button type="button" class="district-button" data-district="${r.district}" aria-label="View ${chamberName(chamber)} District ${r.district}">${r.district}</button></td>` : ''}<td><span class="candidate-name">${esc(c.name)}</span>${c.is_write_in ? '' : `<span class="party-tag">${esc(c.party)}</span>`}</td><td class="number">${votes(c.votes)}</td><td class="number">${pct(c.pct)}</td><td class="table-status">${leading ? esc(statusLabel(r)) : r.status === 'tied' && c.votes === r.candidates[0].votes ? 'Tied' : ''}</td></tr>`;
    }).join('')).join('');
  }

  const candidateRow = c => `<div class="candidate-row"><div class="candidate-line"><span><strong>${esc(c.name)}</strong><br><span class="candidate-meta">${esc(c.is_write_in ? 'Write-in' : partyName(c.party))}</span></span><span><strong>${pct(c.pct)}</strong><br>${votes(c.votes)} votes</span></div><div class="vote-bar" aria-hidden="true"><span class="${partyClass(c.party)}" style="width:${c.pct || 0}%"></span></div></div>`;
  let precinctRequest, statewideRequest, precinctGeometryRequest, precinctLayer;

  async function drawPrecincts(panel, leaders, precinctNames, selectPrecinct, statewide) {
    if (!map || (!districts && !statewide)) return;
    try {
      precinctGeometryRequest ??= fetch('/data/ri_turnout_2024_precinct.geojson').then(response => {
        if (!response.ok) throw new Error('Precinct boundaries unavailable');
        return response.json();
      }).catch(error => {
        precinctGeometryRequest = null;
        throw error;
      });
      const boundaries = await precinctGeometryRequest;
      if (!panel.isConnected || (!districts && !statewide)) return;
      precinctLayer = L.geoJSON(boundaries, {
        filter: feature => leaders.has(feature.properties.DISTRICT),
        bubblingMouseEvents: false,
        onEachFeature(feature, layer) {
          const id = feature.properties.DISTRICT;
          const leader = leaders.get(id);
          layer.setStyle({fillColor:leader.color});
          layer.bindTooltip(`${esc(precinctNames[id])}<br>${esc(leader.label)}`, {sticky:true});
          layer.on('click', () => selectPrecinct(id));
        }
      }).addTo(map);
      precinctLayer.eachLayer(layer => {
        const id = layer.feature.properties.DISTRICT;
        const el = layer.getElement();
        if (!el) return;
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.setAttribute('aria-label', precinctNames[id] + '. Select for results.');
        el.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectPrecinct(id);
          }
        });
      });
      panel.querySelector('.precinct-map-note').textContent = 'Each precinct is shaded by its vote leader. Select one on the map or use the list.';
      highlightPrecinct($('resultPrecinct').value);
      if (statewide && precinctLayer.getBounds().isValid()) map.fitBounds(precinctLayer.getBounds(), {padding:[25,25],animate:false});
    } catch {
      if (panel.isConnected) panel.querySelector('.precinct-map-note').textContent = 'Map boundaries could not load. Use the list to see precinct returns.';
    }
  }

  function highlightPrecinct(id) {
    precinctLayer?.eachLayer(layer => {
      const active = layer.feature.properties.DISTRICT === id;
      layer.setStyle({color:active ? '#ffdc75' : '#fff', weight:active ? 4 : 2, opacity:1,
        fillOpacity:.96});
      layer.getElement()?.setAttribute('aria-pressed', String(active));
      if (active) layer.bringToFront();
    });
  }

  function tally(candidates, counts) {
    const total = counts.reduce((sum, count) => sum + count, 0);
    const rows = candidates.map(([name, party, is_write_in], index) =>
      ({name, party:party?.toUpperCase(), is_write_in, votes:counts[index], pct:total ? 100 * counts[index] / total : null}));
    rows.sort((a,b) => b.votes - a.votes);
    return `${rows.map(candidateRow).join('')}<p class="source-count">${votes(total)} total votes</p>`;
  }

  async function renderPrecincts(panel, race, statewide = false) {
    try {
      if (statewide) {
        statewideRequest ??= fetch('/data/statewide_precinct_results_2026.json').then(response => {
          if (!response.ok) throw new Error('Statewide returns unavailable');
          return response.json();
        }).catch(error => {
          statewideRequest = null;
          throw error;
        });
      }
      const { races, precinctNames } = await (statewide ? statewideRequest : legislativePrecincts());
      if (!panel.isConnected) return;
      const { candidates, precincts, source, totals } = races[statewide ? race : `${race.chamber}-${race.district}`];
      const alternateColors = ['#19766f', '#8051a4', '#a55627', '#466237', '#973961'];
      const used = new Set();
      const choices = candidates.map(([label, party, writeIn]) => {
        const preferred = colors[party?.toUpperCase()];
        const color = writeIn ? '#596373' : [preferred, ...alternateColors].find(value => value && !used.has(value)) || '#343746';
        used.add(color);
        return {label, color};
      });
      const neutral = {label:'Tied or no votes', color:'#adb7c4'};
      const leaders = new Map(precincts.map(([id, counts]) => {
        const high = Math.max(...counts);
        const index = counts.indexOf(high);
        return [id, high > 0 && counts.lastIndexOf(high) === index ? choices[index] : neutral];
      }));
      const visibleColors = new Set(leaders.values());
      panel.innerHTML = `<h4>Precinct results</h4>
        <p class="precinct-map-note"></p>
        <div class="legend" aria-label="Precinct leader colors">${[...choices, neutral].filter(choice => visibleColors.has(choice)).map(({label, color}) =>
          `<span><i class="swatch" style="background:${color}" aria-hidden="true"></i>${esc(label)}</span>`).join('')}</div>
        <label for="resultPrecinct">Voting precinct</label>
        <select id="resultPrecinct">${statewide ? '<option value="">Statewide totals</option>' : ''}${precincts.map(([id]) =>
          `<option value="${esc(id)}">${esc(precinctNames[id])}</option>`).join('')}</select>
        <div id="precinctTally" aria-live="polite"></div>
        <p class="source-count">Official returns include write-ins. ${statewide ? 'Limited-ballot and federal reporting units appear in the list and count toward statewide totals.' : 'The district summary above uses an earlier snapshot.'}</p>
        <a href="${esc(source)}" target="_blank" rel="noopener">Official state contest returns ↗</a>`;
      const picker = $('resultPrecinct');
      function showPrecinct() {
        const counts = picker.value ? precincts.find(([id]) => id === picker.value)[1] : totals;
        highlightPrecinct(picker.value);
        $('precinctTally').innerHTML = tally(candidates, counts);
      }
      picker.addEventListener('change', showPrecinct);
      showPrecinct();
      drawPrecincts(panel, leaders, precinctNames, id => {
        picker.value = id;
        showPrecinct();
        if (window.matchMedia('(max-width: 820px)').matches) panel.scrollIntoView({block:'nearest'});
      }, statewide);
    } catch {
      if (panel.isConnected) panel.innerHTML = '<h4>Precinct results</h4><p>Precinct results couldn’t load. Try selecting the district again.</p>';
    }
  }

  function legislativePrecincts() {
    return precinctRequest ??= fetch('/data/general_precinct_results_2026.json').then(response => {
        if (!response.ok) throw new Error('Precinct results unavailable');
        return response.json();
      }).catch(error => {
        precinctRequest = null;
        throw error;
      });
  }

  async function renderLegislativePrecincts() {
    const mapChamber = chamber;
    $('districtDetail').innerHTML = '<h3>Select a precinct</h3><div id="legislativePrecinctPanel"><p>Loading official precinct returns…</p></div>';
    const panel = $('legislativePrecinctPanel');
    try {
      const {races, precinctNames} = await legislativePrecincts();
      if (!panel.isConnected) return;
      const results = new Map();
      const leaders = new Map();
      for (const {district} of raceList()) {
        const race = races[`${mapChamber}-${district}`];
        for (const [id, counts] of race.precincts) {
          const high = Math.max(...counts);
          const index = counts.indexOf(high);
          const winner = high > 0 && counts.lastIndexOf(high) === index ? race.candidates[index] : null;
          const party = winner?.[1]?.toUpperCase();
          results.set(id, {race, district, counts});
          leaders.set(id, {label:winner?.[0] || 'Tied or no votes', color:winner ? colors[party] || '#19766f' : '#adb7c4'});
        }
      }
      panel.innerHTML = `<p class="precinct-map-note">Select a precinct to see results for its legislative district.</p>
        <label for="resultPrecinct">Voting precinct</label>
        <select id="resultPrecinct"><option value="">Choose a precinct</option>${[...results.keys()].sort().map(id =>
          `<option value="${esc(id)}">${esc(precinctNames[id])}</option>`).join('')}</select>
        <div id="precinctTally" aria-live="polite"></div>`;
      const picker = $('resultPrecinct');
      function show(id) {
        picker.value = id;
        highlightPrecinct(id);
        const result = results.get(id);
        $('precinctTally').innerHTML = result ? `<h4>${chamberName(mapChamber)} District ${result.district}</h4>${tally(result.race.candidates, result.counts)}<a href="${esc(result.race.source)}" target="_blank" rel="noopener">Official state contest returns ↗</a>` : '';
      }
      picker.addEventListener('change', () => show(picker.value));
      drawPrecincts(panel, leaders, precinctNames, id => {
        show(id);
        if (window.matchMedia('(max-width: 820px)').matches) panel.scrollIntoView({block:'nearest'});
      }, true);
    } catch {
      if (panel.isConnected) panel.textContent = 'Precinct returns could not load. Try switching map views.';
    }
  }

  function renderStatewide() {
    precinctLayer?.remove();
    precinctLayer = null;
    $('districtDetail').innerHTML = `<p class="eyebrow">Official statewide returns</p><h3>${statewideOffices[office]}</h3><section class="precinct-results" id="precinctResults"><p>Loading official returns…</p></section>`;
    renderPrecincts($('precinctResults'), office, true);
    writeUrl();
  }

  function renderDetail() {
    precinctLayer?.remove();
    precinctLayer = null;
    const r = raceList().find(r => r.district === selected);
    if (!r) {
      selected = null;
      $('districtDetail').innerHTML = '<h3>Select a district</h3><p>Choose a district on the map, in the dropdown, or in the results table to see district totals and precinct returns.</p>';
      return;
    }
    const reporting = r.reporting;
    const reportingText = reporting && Number.isFinite(reporting.reportingUnits) && Number.isFinite(reporting.totalUnits) ? `${reporting.reportingUnits} of ${reporting.totalUnits} source reporting units` : 'Reporting-unit count unavailable';
    const change = r.party_change ? `<p class="party-change">Party change in current returns: ${esc(partyName(r.previous_party))} → ${esc(partyName(r.leader_party))}</p>` : '';
    $('districtDetail').innerHTML = `<p class="eyebrow">${chamberName(chamber)}</p><h3>District ${r.district}</h3><span class="race-status">${esc(statusLabel(r))}</span>${change}<div>${r.candidates.map(candidateRow).join('')}</div><p class="source-count">${votes(r.total_votes)} total votes · ${esc(reportingText)}<br>Reporting units are not a ballot-count percentage.</p>${!r.is_unopposed && r.margin_votes !== null ? `<p>Lead: <strong>${votes(r.margin_votes)} votes</strong> · ${r.margin_pct.toFixed(1)} percentage points</p>` : ''}<div class="detail-links"><a href="/races/${chamber}-${r.district}.html">Race &amp; candidate profiles ↗</a><a href="${esc(r.source_url)}" target="_blank" rel="noopener">State results ↗</a></div><section class="precinct-results" id="precinctResults"><h4>Precinct results</h4><p>Loading precinct returns…</p></section>`;
    renderPrecincts($('precinctResults'), r);
  }

  function style(feature) {
    const r = raceList().find(r => r.district === Number(feature.properties.district_number));
    return {fillColor: colors[r?.leader_party] || colors.OTHER, fillOpacity: .78, color: Number(feature.properties.district_number) === selected ? '#111c3d' : '#fff', weight: Number(feature.properties.district_number) === selected ? 3 : 1};
  }

  function chooseDistrict(number, focusMap = true) {
    selected = number ? Number(number) : null;
    renderDetail();
    $('district').value = selected ? String(selected) : '';
    renderTable();
    if (districts) {
      districts.setStyle(style);
      if (focusMap) {
        const layer = districts.getLayers().find(l => Number(l.feature.properties.district_number) === selected);
        map.fitBounds(layer ? layer.getBounds() : districts.getBounds(), {padding:[25,25], maxZoom:13, animate:false});
      }
    }
    writeUrl();
  }

  async function renderMap() {
    const current = ++request;
    $('resultsMap').setAttribute('aria-busy','true');
    if (districts) {districts.remove(); districts = null;}
    precinctLayer?.remove();
    precinctLayer = null;
    try {
      if (!window.L) throw new Error('Map library unavailable');
      if (!map) {
        $('mapFallback').remove();
        map = L.map('resultsMap', {scrollWheelZoom:false}).setView([41.68,-71.5],9);
        map.attributionControl.addAttribution('Boundaries: RIEP / U.S. Census via U.S. Atlas · Precincts: RIEP 2024 layer');
        fetch('/data/results_map_context.geojson').then(response => {if (!response.ok) throw new Error('Context unavailable'); return response.json();}).then(context => {
          L.geoJSON(context, {interactive:false, style:{color:'#c5cdd6', weight:1, fillColor:'#dfe5ea', fillOpacity:1}}).addTo(map).bringToBack();
        }).catch(error => console.warn(error.message));
      }
      if (chamber === 'statewide') {
        renderStatewide();
        $('resultsMap').setAttribute('aria-busy','false');
        return;
      }
      if (precinctView) {
        renderLegislativePrecincts();
        $('resultsMap').setAttribute('aria-busy','false');
        return;
      }
      if (!geometry[chamber]) {
        const response = await fetch(`/data/${chamber}_new.geojson`);
        if (!response.ok) throw new Error('District boundaries could not be loaded');
        geometry[chamber] = await response.json();
      }
      if (current !== request) return;
      if (districts) districts.remove();
      districts = L.geoJSON(geometry[chamber], {
        style,
        onEachFeature(feature, layer) {
          const d = Number(feature.properties.district_number);
          const r = raceList().find(r => r.district === d);
          layer.bindTooltip(`<strong>${chamberName(chamber)} District ${d}</strong><br>${esc(r.leader_name || statusLabel(r))}${r.leader_party ? ` (${esc(r.leader_party)})` : ''}<br>${esc(statusLabel(r))}`);
          layer.on('click', () => chooseDistrict(d));
          layer.on('mouseover', () => layer.setStyle({weight:3}));
          layer.on('mouseout', () => layer.setStyle(style(feature)));
        }
      }).addTo(map);
      districts.eachLayer(layer => {
        const el = layer.getElement();
        if (!el) return;
        const d = Number(layer.feature.properties.district_number);
        el.setAttribute('role','button');
        el.setAttribute('tabindex','0');
        el.setAttribute('aria-label', `${chamberName(chamber)} District ${d}. ${raceList().find(r => r.district === d)?.leader_name || 'No leader'}. Select for results.`);
        el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') {e.preventDefault(); chooseDistrict(d);} });
      });
      chooseDistrict(selected);
      $('resultsMap').setAttribute('aria-busy','false');
    } catch (error) {
      if (current !== request) return;
      if (!map) $('resultsMap').textContent = 'The map could not load. All district results remain available in the dropdown and table below.';
      else {
        $('error').hidden = false;
        $('error').textContent = 'District boundaries could not load. Please use the district dropdown or results table.';
      }
      $('resultsMap').setAttribute('aria-busy','false');
      console.error(error);
    }
  }

  function setChamber(next, keepDistrict = false) {
    chamber = next;
    if (!keepDistrict) selected = null;
    document.querySelectorAll('[data-chamber]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.chamber === chamber)));
    const statewide = chamber === 'statewide';
    for (const id of ['districtControl','districtLegend','resultsTable','browseDistrictResults']) $(id).hidden = statewide;
    $('officeControl').hidden = !statewide;
    $('mapViewControl').hidden = statewide;
    $('mapView').value = precinctView ? 'precincts' : 'districts';
    $('districtControl').hidden = statewide || precinctView;
    $('districtLegend').hidden = statewide || precinctView;
    $('precinctPartyLegend').hidden = statewide || !precinctView;
    if (!statewide && precinctView) selected = null;
    $('mapHeading').textContent = statewide ? 'Statewide results by precinct' : precinctView ? chamberName(chamber) + ' results by precinct' : 'Results by district';
    $('resultsMap').setAttribute('aria-label', (statewide || precinctView) ? 'Rhode Island statewide precinct results map' : 'Rhode Island legislative district results map');
    if (statewide) {
      renderMap();
      return;
    }
    $('district').innerHTML = '<option value="">All districts</option>' + raceList().map(r => `<option value="${r.district}">District ${r.district}</option>`).join('');
    renderDetail(); renderTable();
    $('district').value = selected ? String(selected) : '';
    writeUrl();
    renderMap();
  }

  async function init() {
    try {
      const response = await fetch('/data/general_results_2026.json', {cache:'no-cache'});
      if (!response.ok) throw new Error(`Results request returned ${response.status}`);
      data = await response.json();
      if (data.races.length !== 113) throw new Error('Results snapshot is incomplete');
      geometry = {};
      $('resultStatus').textContent = data.is_official ? 'Official results' : 'Unofficial results';
      const asOf = new Date(data.source_as_of).toLocaleString('en-US', {timeZone:'America/New_York', month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short'});
      $('sourceTime').textContent = `State data as of ${asOf}`;
      renderTotals();
      document.querySelectorAll('[data-chamber]').forEach(button => button.addEventListener('click', () => setChamber(button.dataset.chamber)));
      $('district').addEventListener('change', e => chooseDistrict(e.target.value));
      $('office').innerHTML = Object.entries(statewideOffices).map(([key,label]) => `<option value="${key}">${label}</option>`).join('');
      $('office').value = office;
      $('office').addEventListener('change', event => {
        office = event.target.value;
        renderStatewide();
      });
      $('resetMap').addEventListener('click', () => chamber === 'statewide' ? renderStatewide() : precinctView ? renderMap() : chooseDistrict(null));
      $('mapView').addEventListener('change', event => {
        precinctView = event.target.value === 'precincts';
        setChamber(chamber);
      });
      $('resultRows').addEventListener('click', e => {const button = e.target.closest('[data-district]'); if (button) {if (precinctView) {precinctView = false; setChamber(chamber);} chooseDistrict(button.dataset.district); $('mapHeading').scrollIntoView({block:'start'});} });
      setChamber(chamber, true);
    } catch (error) {
      $('resultStatus').textContent = 'Results unavailable';
      $('error').hidden = false;
      $('error').textContent = 'Results could not be loaded. Please reload this page or use the state source link above.';
      console.error(error);
    }
  }
  init();
})();
