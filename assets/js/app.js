/* Saveurs & Santé - shared app logic + cartes illustrées SVG de secours */
(function(){
  const DATA = window.SS_DATA || {recettes:[]};
  const K = {
    user: 'ss_user',
    users: 'ss_users',
    favs: 'ss_favs',       // {email: [id_recette,...]}
    seen: 'ss_seen',       // {email: [{id, date}]}
    comments: 'ss_comments'// {email: [{id_recette, titre, note, text, date}]}
  };

  function escapeHtml(s){
    return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }
  function norm(s){
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  }
  function fmtMin(n){
    n = Number(n)||0;
    if(n <= 0) return '0 min';
    if(n < 60) return n + ' min';
    const h = Math.floor(n/60), m = n%60;
    return h + ' h' + (m? (' ' + m + ' min') : '');
  }
  function recipeById(id){ return DATA.recettes.find(r => r.id_recette === Number(id)); }
  function recipes(){ return DATA.recettes || []; }

  /* ---------- Cartes illustrées « cozy illustration » ---------- */

  // Fonds pastel doux, légèrement nuancés selon le type de plat.
  const PALETTES = {
    'Dessert':         {bg:'#F3D5B5', light:'#FBEAD8', accent:'#C97B5A', ink:'#7A5E4C'},
    'Pâtisserie':      {bg:'#F6DEC4', light:'#FDF1E4', accent:'#D08C5E', ink:'#7D6149'},
    'Boisson':         {bg:'#D8E3EC', light:'#EEF4F9', accent:'#6E92AE', ink:'#4E667C'},
    'Soupe / Velouté': {bg:'#E7E3D2', light:'#F6F3E8', accent:'#A88A4E', ink:'#6B634C'},
    'Entrée froide':   {bg:'#E1E9DF', light:'#F2F6EF', accent:'#7C9B6B', ink:'#526B55'},
    'Entrée chaude':   {bg:'#D8E2DC', light:'#EDF2EE', accent:'#7E967E', ink:'#51685C'},
    'Plat principal':  {bg:'#D8E2DC', light:'#EEF3EF', accent:'#B57654', ink:'#52665B'},
    'Accompagnement':  {bg:'#DDE6D7', light:'#F0F5EA', accent:'#8A9E60', ink:'#58694E'}
  };
  const DEFAULT_PALETTE = PALETTES['Plat principal'];

  function paletteFor(r){
    return (r && PALETTES[r.type_plat]) || DEFAULT_PALETTE;
  }

  // Choix du motifvectoriel selon le type de plat ET le nom de la recette.
  function classify(r){
    if(!r) return 'cloche';
    const t = norm(r && r.titre);
    const type = (r && r.type_plat) || '';

    if(type === 'Boisson' || /boisson|jus|limonade|cocktail|sangria|horchata|mojito|daiquiri|tequila|lassi|smoothie|milkshake|the |cafe |cappuccino|punch|jallab|ayran|kafae|salep|chai|infusion/.test(t)) return 'boisson';
    if(type === 'Soupe / Velouté' || /soupe|veloute|potage|bouillon|chowder|gazpacho|consomme|tarhana|fasolada|revithada|yayla|tom yum|tom kha|kuay jap|gaeng/.test(t)) return 'soupe';
    if(/tajine|tagine/.test(t)) return 'tajine';
    if(/pain |baguette|brioche|ensaimada|salapao|naan|pita|tortilla|galette|focaccia|chapati|kandil simidi/.test(t)) return 'pain';
    if(type === 'Pâtisserie' || /madeleine|croissant|pain au chocolat|eclair|tarte|gateau|cake|brownie|cookie|biscuit|flan|churros|beignet|muffin|cupcake|baklava|kourabiedes|melomakarona|galaktoboureko|portokalopita|karidopita|clafoutis|tiramisu|tarta |magdalenas|roscon|karantika|khanom|lokma|loukoumad|panna cotta|cheesecake|quiche|pizza/.test(t)) return 'patisserie';
    if(type === 'Dessert' || /dessert|mousse|creme|pudding|natillas|arroz con leche|riz au lait|sorbet|glace|compote|yaourt|yogourt|halva|kheer|kulfi|salade de fruits|chocolat/.test(t)) return 'dessert';
    if(/salade|taboule|tzatziki|crudite|olives|cucumber|ensaladilla|nicoise|horiatiki|coleslaw|som tam|carpaccio|bruschetta/.test(t)) return 'salade';
    if(/poisson|saumon|cabillaud|morue|thon|sardine|crevette|calamar|moules|palourde|fruits de mer|paella|ceviche|fish|seafood|bouillabaisse|tempura|teriyaki|huitres|anchois/.test(t)) return 'poisson';
    if(/pates|pasta|spaghetti|lasagne|risotto|couscous|semoule|riz|rice|noodle|nouilles|pastitsio|macaroni|kabsa|biryani|pilaf|vermicelle|orzo/.test(t)) return 'pates';
    if(/mijote|ragout|daube|bourguignon|stew|curry|chili|carbonnade|goulash|pastitsada|braise|bouef|agneau|porc|poulet|chicken|steak|kebab|brochette|hamburger|burger|meatloaf|roti|roast|kotopoulo|xoirino|moussaka|croqueta|croquette|taco|empanada|samosa/.test(t)) return 'mijote';
    if(type === 'Entrée froide' || type === 'Entrée chaude') return 'entree';
    return 'legumes';
  }

  function steam(ink){
    return `<g fill="none" stroke="${ink}" stroke-opacity=".42" stroke-width="2.4" stroke-linecap="round">
      <path d="M366 168c-10-14 10-24 0-38s10-24 0-38"/>
      <path d="M400 158c-10-14 10-24 0-38s10-24 0-38"/>
      <path d="M434 168c-10-14 10-24 0-38s10-24 0-38"/>
    </g>`;
  }

  function motif(kind, ink, accent, cream){
    const plate = `<ellipse cx="400" cy="386" rx="162" ry="17" fill="${accent}" fill-opacity=".16"/>
      <ellipse cx="400" cy="376" rx="150" ry="15" fill="${cream}" stroke="${ink}" stroke-width="2.6"/>`;

    switch(kind){
      case 'cloche':
        return `${plate}
          <path d="M386 218c0-13 6-22 14-22s14 9 14 22" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
          <circle cx="400" cy="190" r="7.5" fill="${cream}" stroke="${ink}" stroke-width="2.8"/>
          <rect x="382" y="216" width="36" height="9" rx="4" fill="${cream}" stroke="${ink}" stroke-width="2.4"/>
          <path d="M262 366c0-82 61.8-148 138-148s138 66 138 148Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M296 340c8-58 49-102 98-110" fill="none" stroke="#FFFFFF" stroke-opacity=".75" stroke-width="6" stroke-linecap="round"/>
          <path d="M232 378h336c0 14-10 22-24 22H256c-14 0-24-8-24-22Z" fill="${cream}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M188 246v46c0 16 10 26 22 26s22-10 22-26v-46M188 246v-46M199 246v-46M210 246v-46M221 246v-46M210 318v124" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" opacity=".75"/>
          <path d="M590 442V268c0-32 13-54 25-66 4 24 4 48-2 72-4 16-6 30-6 44v124M607 442v52" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" opacity=".75"/>`;

      case 'patisserie':
        return `${plate}
          <path d="M292 258h216v94c0 12-10 20-22 20H314c-12 0-22-8-22-20Z" fill="${cream}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M292 306h216M292 326h216" stroke="${ink}" stroke-width="2" stroke-opacity=".38"/>
          <path d="M292 326h216" stroke="${accent}" stroke-width="3.2" stroke-opacity=".55"/>
          <path d="M286 260c0-30 50-52 114-52s114 22 114 52c0 12-8 16-16 12-8-4-14 14-24 14s-14-16-24-16-14 18-26 18-14-18-24-18-14 16-24 16-16-18-26-18-16 16-26 16-14-14-22-10c-8 4-16 0-16-12Z" fill="#FFFDF7" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M400 206c-4-16 6-28 16-32" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M410 178c12-8 24-6 30 2-10 8-20 9-30-2Z" fill="${accent}" fill-opacity=".45" stroke="${ink}" stroke-width="2"/>
          <circle cx="400" cy="202" r="13" fill="${accent}" fill-opacity=".65" stroke="${ink}" stroke-width="2.8"/>
          <circle cx="396" cy="198" r="3" fill="#FFFDF7" opacity=".85"/>`;

      case 'dessert':
        return `${plate}
          <path d="M306 264h188l-16 98c-2 12-12 20-24 20H346c-12 0-22-8-24-20Z" fill="${cream}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M324 318c22 10 48 10 76 0s48-10 76 0" fill="none" stroke="${accent}" stroke-width="2.4" stroke-opacity=".55" stroke-linecap="round"/>
          <ellipse cx="400" cy="264" rx="94" ry="22" fill="${accent}" fill-opacity=".48" stroke="${ink}" stroke-width="3"/>
          <ellipse cx="400" cy="260" rx="70" ry="13" fill="#FFFDF7" fill-opacity=".6"/>
          <path d="M472 238l58-70" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
          <ellipse cx="540" cy="158" rx="12" ry="17" transform="rotate(40 540 158)" fill="${cream}" stroke="${ink}" stroke-width="2.6"/>
          <circle cx="368" cy="256" r="4" fill="${accent}"/><circle cx="424" cy="260" r="3.5" fill="${accent}"/>`;

      case 'boisson':
        return `<ellipse cx="400" cy="392" rx="120" ry="14" fill="${accent}" fill-opacity=".16"/>
          <path d="M340 176h120l-14 188c-1 10-9 16-19 16h-54c-10 0-18-6-19-16Z" fill="${cream}" fill-opacity=".8" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M346 236h108l-8 128c-1 8-7 12-15 12h-62c-8 0-14-4-15-12Z" fill="${accent}" fill-opacity=".34"/>
          <path d="M340 176h120" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>
          <path d="M418 116l-16 60" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
          <rect x="362" y="252" width="30" height="30" rx="5" transform="rotate(-12 377 267)" fill="#FFFDF7" fill-opacity=".88" stroke="${ink}" stroke-width="2"/>
          <rect x="410" y="286" width="28" height="28" rx="5" transform="rotate(14 424 300)" fill="#FFFDF7" fill-opacity=".88" stroke="${ink}" stroke-width="2"/>
          <circle cx="442" cy="196" r="22" fill="${accent}" fill-opacity=".42" stroke="${ink}" stroke-width="2.6"/>
          <path d="M442 174v44M420 196h44M426 180l32 32M458 180l-32 32" stroke="${ink}" stroke-width="1.4" stroke-opacity=".5"/>
          <circle cx="376" cy="336" r="3.5" fill="${ink}" opacity=".38"/><circle cx="422" cy="348" r="2.8" fill="${ink}" opacity=".38"/>`;

      case 'soupe':
        return `${steam(ink)}
          <ellipse cx="400" cy="392" rx="164" ry="16" fill="${accent}" fill-opacity=".16"/>
          <path d="M264 258h272c0 74-52 126-136 126s-136-52-136-126Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <ellipse cx="400" cy="258" rx="136" ry="26" fill="${accent}" fill-opacity=".38" stroke="${ink}" stroke-width="3"/>
          <ellipse cx="400" cy="258" rx="106" ry="17" fill="#FFFDF7" fill-opacity=".4"/>
          <circle cx="368" cy="256" r="4" fill="${ink}" opacity=".35"/><circle cx="424" cy="262" r="3" fill="${ink}" opacity=".35"/><circle cx="438" cy="250" r="2.5" fill="${ink}" opacity=".35"/>
          <path d="M500 246l56-62" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M486 238c0-14 10-22 22-22s22 8 22 22-10 18-22 18-22-4-22-18Z" fill="${cream}" stroke="${ink}" stroke-width="2.6"/>`;

      case 'tajine':
        return `${steam(ink)}
          <ellipse cx="400" cy="396" rx="168" ry="17" fill="${accent}" fill-opacity=".16"/>
          <path d="M278 350h244l-14 34c-2 8-10 12-20 12H312c-10 0-18-4-20-12Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M286 350c0-74 48-142 114-166 66 24 114 92 114 166Z" fill="${cream}" stroke="${ink}" stroke-width="3.4" stroke-linejoin="round"/>
          <path d="M286 350h228" stroke="${ink}" stroke-width="3.2"/>
          <path d="M318 328c22-10 42-10 64 0s42 10 64 0 34-8 40-4" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>
          <path d="M336 292c18-8 32-8 48 0s32 8 48 0 24-6 32-2" fill="none" stroke="${ink}" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"/>
          <circle cx="400" cy="180" r="12" fill="${accent}" fill-opacity=".45" stroke="${ink}" stroke-width="3"/>`;

      case 'salade':
        return `${plate}
          <path d="M258 266h284c0 66-56 114-142 114s-142-48-142-114Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <ellipse cx="400" cy="266" rx="142" ry="26" fill="#FFFDF7" stroke="${ink}" stroke-width="3"/>
          <path d="M330 258c-26-34-14-70 18-78 12 28 10 56-18 78Z" fill="${accent}" fill-opacity=".35" stroke="${ink}" stroke-width="2.6"/>
          <path d="M462 258c26-34 14-70-18-78-12 28-10 56 18 78Z" fill="${accent}" fill-opacity=".35" stroke="${ink}" stroke-width="2.6"/>
          <path d="M400 252c-20-40-4-76 0-84 14 24 22 56 0 84Z" fill="${accent}" fill-opacity=".5" stroke="${ink}" stroke-width="2.6"/>
          <circle cx="356" cy="256" r="22" fill="${accent}" fill-opacity=".55" stroke="${ink}" stroke-width="2.4"/>
          <path d="M356 234v44M334 256h44" stroke="${ink}" stroke-width="1.4" stroke-opacity=".45"/>
          <circle cx="446" cy="258" r="18" fill="${cream}" stroke="${ink}" stroke-width="2.4"/>
          <circle cx="446" cy="258" r="10" fill="${accent}" fill-opacity=".25" stroke="${ink}" stroke-width="1.4"/>
          <circle cx="400" cy="272" r="9" fill="${accent}" fill-opacity=".65" stroke="${ink}" stroke-width="2"/>`;

      case 'poisson':
        return `${plate}
          <path d="M270 294c42-52 128-62 198-24 26 14 44 24 62 24-18 0-36 10-62 24-70 38-156 28-198-24Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M530 294l52-38v76Z" fill="${accent}" fill-opacity=".35" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M356 250c16-24 44-28 62-12" fill="${cream}" stroke="${ink}" stroke-width="2.6"/>
          <circle cx="314" cy="286" r="5" fill="${ink}"/>
          <path d="M350 276c30 12 60 12 90 0M350 312c30-12 60-12 90 0" fill="none" stroke="${ink}" stroke-width="2" stroke-opacity=".45"/>
          <path d="M340 348a28 28 0 0 0 44-4l-22-12Z" fill="${accent}" fill-opacity=".45" stroke="${ink}" stroke-width="2.2"/>`;

      case 'pates':
        return `<ellipse cx="400" cy="386" rx="160" ry="16" fill="${accent}" fill-opacity=".16"/>
          <path d="M272 278h256c0 58-52 100-128 100s-128-42-128-100Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <ellipse cx="400" cy="278" rx="128" ry="26" fill="#FFFDF7" stroke="${ink}" stroke-width="3"/>
          <path d="M328 276c16-22 52-26 76-12s48 18 68-4M336 288c22-12 48-14 66 0s44 16 64 0M350 264c18 14 42 16 62 2s38-14 56 4" fill="none" stroke="${accent}" stroke-width="3.4" stroke-linecap="round"/>
          <circle cx="400" cy="276" r="22" fill="${accent}" fill-opacity=".5" stroke="${ink}" stroke-width="2.4"/>
          <path d="M400 254c-14-16-6-30 6-34 10 14 8 26-6 34Z" fill="${accent}" fill-opacity=".4" stroke="${ink}" stroke-width="2.2"/>
          <path d="M524 240l34-88" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M550 162l8-22c2-6 12-6 14 0l8 22" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M548 160v-26M556 158v-28M564 160v-26" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`;

      case 'pain':
        return `${plate}
          <path d="M262 324c0-44 62-80 138-80s138 36 138 80c0 14-12 22-28 22H290c-16 0-28-8-28-22Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M330 264c-8 20-8 42 0 62M400 248c-8 24-8 50 0 74M470 264c-8 20-8 42 0 62" fill="none" stroke="${ink}" stroke-width="2.6" stroke-opacity=".55" stroke-linecap="round"/>
          <circle cx="304" cy="362" r="3" fill="${accent}"/><circle cx="494" cy="360" r="3" fill="${accent}"/>`;

      case 'entree':
        return `<ellipse cx="400" cy="378" rx="162" ry="18" fill="${accent}" fill-opacity=".16"/>
          <ellipse cx="400" cy="366" rx="154" ry="20" fill="${cream}" stroke="${ink}" stroke-width="3"/>
          <path d="M312 316l64-32 30 54-64 32Z" fill="#FFFDF7" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
          <path d="M326 308l52-24 18 34-52 24Z" fill="${accent}" fill-opacity=".35" stroke="${ink}" stroke-width="2"/>
          <path d="M424 288l64 32-30 54-64-32Z" fill="#FFFDF7" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
          <path d="M434 300l48 24-16 28-48-24Z" fill="${accent}" fill-opacity=".35" stroke="${ink}" stroke-width="2"/>
          <circle cx="400" cy="356" r="9" fill="${accent}" fill-opacity=".6" stroke="${ink}" stroke-width="2.2"/>
          <circle cx="368" cy="364" r="7" fill="${accent}" fill-opacity=".45" stroke="${ink}" stroke-width="2"/>`;

      case 'mijote':
        return `${steam(ink)}
          ${plate}
          <path d="M290 268h220v88c0 18-14 32-32 32H322c-18 0-32-14-32-32Z" fill="${cream}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M274 268h252" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/>
          <path d="M270 250h260v18H270Z" fill="${cream}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <path d="M272 282c-24 0-30 14-22 26 6 8 16 8 22 8" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M528 282c24 0 30 14 22 26-6 8-16 8-22 8" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M330 320c22 12 42 12 70 0s48-12 70 0" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>
          <circle cx="400" cy="236" r="10" fill="${accent}" fill-opacity=".45" stroke="${ink}" stroke-width="2.8"/>`;

      default: /* legumes */
        return `<ellipse cx="400" cy="378" rx="162" ry="18" fill="${accent}" fill-opacity=".16"/>
          <ellipse cx="400" cy="366" rx="154" ry="20" fill="${cream}" stroke="${ink}" stroke-width="3"/>
          <path d="M330 322c-12-30-8-64 14-86 20 26 24 58 8 88Z" fill="${accent}" fill-opacity=".45" stroke="${ink}" stroke-width="2.8"/>
          <path d="M344 236c-6-18-18-24-28-22 4 14 14 22 28 22ZM344 236c6-18 18-24 28-22-4 14-14 22-28 22Z" fill="${cream}" stroke="${ink}" stroke-width="2.4"/>
          <path d="M432 290c20-40 56-48 76-28 18 20 6 58-28 72-22 10-44 4-48-12-4-12 0-22 0-32Z" fill="${accent}" fill-opacity=".35" stroke="${ink}" stroke-width="2.8"/>
          <path d="M506 262c10-14 22-16 28-12" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M392 336c-22-16-20-44 0-56 20 12 22 40 0 56Z" fill="${cream}" stroke="${ink}" stroke-width="2.6"/>
          <path d="M392 336v-50" stroke="${ink}" stroke-width="1.8" stroke-opacity=".5"/>`;
    }
  }

  let svgUid = 0;
  function wrapTitle(title, maxChars){
    const words = String(title || '').trim().split(/\s+/);
    const lines = [];
    let cur = '';
    let limit = maxChars || 34;
    for(const w of words){
      if((cur + ' ' + w).trim().length > limit && cur){
        lines.push(cur); cur = w; limit = maxChars || 34;
      } else {
        cur = (cur + ' ' + w).trim();
      }
      if(lines.length === 2) break;
    }
    if(cur && lines.length < 2) lines.push(cur);
    if(lines.length === 2 && words.join(' ').length > lines[0].length + lines[1].length + 1){
      lines[1] = lines[1].replace(/[.,;:!?]+$/, '') + '…';
    }
    return lines;
  }

  function illustratedSvg(r, opts){
    const p = paletteFor(r);
    const kind = classify(r);
    const cream = '#FFFDF7';
    const id = 'ssPastel' + (++svgUid);
    const thumb = !!(opts && opts.thumb);
    const titleLines = thumb ? [] : wrapTitle(r && r.titre, 34);
    const titleSize = titleLines.length && titleLines.some(l => l.length > 30) ? 27 : 31;
    const art = `<g transform="${thumb ? 'translate(400 268) scale(1.16) translate(-400 -268)' : ''}">
      <circle cx="400" cy="262" r="166" fill="${cream}" fill-opacity=".42"/>
      <circle cx="400" cy="262" r="166" fill="none" stroke="${p.ink}" stroke-opacity=".12" stroke-width="1.5" stroke-dasharray="3 9"/>
      ${motif(kind, p.ink, p.accent, cream)}
    </g>`;
    const text = thumb ? '' : `
      <text x="400" y="490" text-anchor="middle" font-family="Fredoka, 'Trebuchet MS', Verdana, sans-serif"
            font-size="${titleSize}" fill="${p.ink}">
        ${titleLines.map((l,i) => `<tspan x="400" dy="${i ? 38 : 0}">${escapeHtml(l)}</tspan>`).join('')}
      </text>
      <text x="400" y="548" text-anchor="middle" font-family="Fredoka, 'Trebuchet MS', Verdana, sans-serif"
            font-size="11" letter-spacing="3.4" fill="${p.ink}" opacity=".62">SAVEURS &amp; SANTÉ</text>`;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"
      preserveAspectRatio="${thumb ? 'xMidYMid slice' : 'xMidYMid meet'}"
      role="img" aria-label="${escapeHtml((r && r.titre) || 'Illustration Saveurs & Santé')}">
      <defs><radialGradient id="${id}" cx="50%" cy="42%" r="72%">
        <stop offset="0%" stop-color="${p.light}"/><stop offset="100%" stop-color="${p.bg}"/>
      </radialGradient></defs>
      <rect width="800" height="600" fill="url(#${id})"/>
      <rect x="22" y="22" width="756" height="556" rx="3" fill="none" stroke="${p.ink}" stroke-opacity=".28" stroke-width="1.5"/>
      <rect x="32" y="32" width="736" height="536" rx="2" fill="none" stroke="${p.ink}" stroke-opacity=".14" stroke-width="1"/>
      ${art}${text}
    </svg>`;
  }

  function illustratedCard(r, opts){
    const p = paletteFor(r);
    const thumb = !!(opts && opts.thumb);
    return `<div class="ss-illustrated-card${thumb ? ' is-thumb' : ''}" data-kind="${classify(r)}"
      style="background:radial-gradient(circle at 50% 42%, ${p.light}, ${p.bg});">
      ${illustratedSvg(r, opts)}
    </div>`;
  }

  function recipeFromImg(img){
    if(!img) return null;
    if(img.dataset.recipeId) return recipeById(img.dataset.recipeId);
    if(img.id === 'rPhoto') return recipeById(new URLSearchParams(location.search).get('id'));
    return null;
  }

  function replaceImgWithCard(img, r){
    if(!img || !img.isConnected) return null;
    img.dataset.ssFallback = '1';
    const isThumb = !!img.closest('.recipe-thumb') || img.classList.contains('thumb-img');
    const card = document.createElement('div');
    card.className = (img.className ? img.className + ' ' : '') + 'ss-illustrated-card' + (isThumb ? ' is-thumb' : '');
    if(img.id) card.id = img.id;
    const recipe = r || recipeFromImg(img);
    const p = paletteFor(recipe);
    card.dataset.kind = classify(recipe);
    card.style.background = `radial-gradient(circle at 50% 42%, ${p.light}, ${p.bg})`;
    card.innerHTML = illustratedSvg(recipe, {thumb:isThumb});
    img.parentNode.insertBefore(card, img);
    img.remove();
    if(isThumb && card.parentElement) card.parentElement.classList.add('is-illustrated');
    return card;
  }

  // Aucune balise <img> ne peut afficher d'icône cassée : on remplace
  // l'élément lui-même par une carte SVG (capture, avant tout rendu).
  document.addEventListener('error', function(e){
    const img = e.target;
    if(!img || img.tagName !== 'IMG' || img.dataset.ssFallback === '1' || img.dataset.ssPreserve === '1') return;
    if(img.dataset.pixabayImage === '1' && img.dataset.pixabayFallback !== '1'){
      img.dataset.pixabayFallback = '1';
      img.dataset.pixabayStatus = 'erreur';
      img.title = 'Photo Pixabay indisponible ; image locale de secours.';
      img.src = (window.SS_BASE || '') + 'assets/img/default.jpg';
      return;
    }
    img.dataset.ssFallback = '1';
    const r = recipeFromImg(img);
    const run = () => replaceImgWithCard(img, r);
    if(typeof queueMicrotask === 'function') queueMicrotask(run); else setTimeout(run, 0);
  }, true);

  // Balaye aussi les images sans src (ou src vide) pour éviter tout espace vide.
  function sweepEmptyImages(){
    document.querySelectorAll('img:not([data-ss-preserve="1"]):not([src]), img:not([data-ss-preserve="1"])[src=""]').forEach(img => {
      replaceImgWithCard(img, recipeFromImg(img));
    });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sweepEmptyImages);
  else sweepEmptyImages();

  /* ---------- Comptes & favouris ---------- */

  function load(key, fallback){
    try{ const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }catch(e){ return fallback; }
  }
  function save(key, val){ localStorage.setItem(key, JSON.stringify(val)); }

  function getUsers(){ return load(K.users, []); }
  function setUsers(u){ save(K.users, u); }
  function currentUser(){ return load(K.user, null); }
  function setCurrentUser(u){ save(K.user, u); }
  function logout(){ localStorage.removeItem(K.user); }

  function getFavs(email){
    const all = load(K.favs, {});
    return all[email] || [];
  }
  function toggleFav(email, id){
    const all = load(K.favs, {});
    const arr = all[email] || [];
    const i = arr.indexOf(Number(id));
    if(i >= 0) arr.splice(i,1); else arr.push(Number(id));
    all[email] = arr; save(K.favs, all); return arr;
  }
  function isFav(email, id){ return getFavs(email).includes(Number(id)); }

  function addSeen(email, id){
    const all = load(K.seen, {});
    const arr = all[email] || [];
    if(!arr.find(x => x.id === Number(id))){
      arr.unshift({id:Number(id), date:new Date().toISOString().slice(0,10)});
      if(arr.length > 50) arr.length = 50;
      all[email] = arr; save(K.seen, all);
    }
  }
  function getSeen(email){ const all = load(K.seen, {}); return all[email] || []; }

  function addComment(email, comment){
    const all = load(K.comments, {});
    const arr = all[email] || [];
    arr.unshift(comment);
    all[email] = arr; save(K.comments, all);
  }
  function getComments(email){ const all = load(K.comments, {}); return all[email] || []; }

  function getIcons(){
    // icon table is intentionally empty for now; use local photos as placeholders
    const base = (window.SS_BASE || '');
    return [
      {id:'photo1', src: base + 'assets/img/photo1.jpg', label:'Icône 1'},
      {id:'photo2', src: base + 'assets/img/photo2.jpg', label:'Icône 2'},
      {id:'photo',  src: base + 'assets/img/photo.jpg',  label:'Icône 3'}
    ];
  }

  function setupNav(){
    const btn = document.querySelector('.menu-toggle');
    const links = document.querySelector('.nav-links');
    if(btn && links){
      btn.addEventListener('click', ()=> links.classList.toggle('open'));
    }
    // mark active
    const path = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-links a[data-page]').forEach(a => {
      if(a.dataset.page === path) a.classList.add('active');
    });
    // account label
    const u = currentUser();
    document.querySelectorAll('[data-account-label]').forEach(el => {
      el.textContent = u ? 'Mon compte' : 'Se connecter';
    });
  }

  function requireUser(){
    const u = currentUser();
    if(!u){ location.href = 'compte.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search); return null; }
    return u;
  }

  /* ---------- Recherche souple d'ingrédients (aucune exclusion) ---------- */
  function ingKey(s){
    return norm(s).replace(/œ/g,'oe').replace(/æ/g,'ae')
      .replace(/[^a-z0-9]+/g,' ').trim();
  }
  function singular(s){
    return s.length > 3 && s.endsWith('s') ? s.slice(0,-1) : s;
  }

  /* Associe des noms d'ingrédients (saisie manuelle ou photo du frigo)
     aux identifiants du catalogue, sans jeter un seul ingrédient reconnu. */
  function resolveIngredientIds(names){
    const catalog = DATA.ingredient || [];
    const byKey = new Map();
    catalog.forEach(i => {
      const k = ingKey(i.nom);
      if(!k) return;
      if(!byKey.has(k)) byKey.set(k, i.id_ingredient);
      const sk = singular(k);
      if(!byKey.has(sk)) byKey.set(sk, i.id_ingredient);
    });
    const ids = new Set();
    (names || []).forEach(raw => {
      const k = ingKey(raw);
      if(!k) return;
      if(byKey.has(k)){ ids.add(byKey.get(k)); return; }
      const sk = singular(k);
      if(byKey.has(sk)){ ids.add(byKey.get(sk)); return; }
      // correspondance partielle (ex. « lait entier » → « lait », « tomates » → « tomate »)
      if(k.length >= 4){
        for(const [key,id] of byKey){
          if(singular(k) === singular(key) || key.includes(sk) || sk.includes(key)){
            ids.add(id); return;
          }
        }
      }
    });
    return ids;
  }

  function ingredientName(id){
    const i = (DATA.ingredient || []).find(x => x.id_ingredient === Number(id));
    return i ? i.nom : '';
  }

  /* Clé de famille pour les noms d'ingrédients issus du PDF :
     « lait », « lait chaud », « lait entier », « litre de lait entier »…
     désignent le même aliment ; « lait de coco » reste distinct. */
  function canonicalIngKey(name){
    const k = ingKey(name);
    if(!k) return '';
    if(/\blait\b/.test(k) && !/\bcoco\b/.test(k)) return 'lait';
    return k;
  }

  /* Compare les ingrédients choisis/détectés à une recette :
     present = en commun (id exact ou même famille d'aliment), missing = absents.
     Aucune recette n'est exclue ici : le tri et l'affichage décident ensuite. */
  function ingredientComparison(r, selectedIds){
    const ids = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || []);
    const recipeIngs = r.ingredients || [];
    const have = new Set(recipeIngs.map(i => i.id));
    const haveKeys = new Map();
    recipeIngs.forEach(i => {
      const k = canonicalIngKey(i.nom);
      if(k && !haveKeys.has(k)) haveKeys.set(k, i.nom);
    });
    const present = [], missing = [];
    ids.forEach(id => {
      const name = ingredientName(id);
      if(!name) return;
      if(have.has(id)){ present.push(name); return; }
      const key = canonicalIngKey(name);
      const matched = key ? haveKeys.get(key) : null;
      if(matched) present.push(matched); else missing.push(name);
    });
    return {present, missing, count: present.length, missingCount: missing.length};
  }

  /* Tri : le moins d'ingrédients manquants en premier, puis budget, temps, titre. */
  function sortByFewestMissing(list, selectedIds){
    return list.slice().sort((a,b) => {
      const ca = ingredientComparison(a, selectedIds), cb = ingredientComparison(b, selectedIds);
      return cb.count - ca.count
        || a.budget_personne - b.budget_personne
        || (a.totalTime || 0) - (b.totalTime || 0)
        || String(a.titre).localeCompare(String(b.titre),'fr');
    });
  }

  function ingredientBadgesHtml(r, selectedIds){
    const ids = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || []);
    if(!ids.size) return '';
    const c = ingredientComparison(r, ids);
    const parts = [];
    if(c.present.length) parts.push(`<span class="ing-note ing-yes">Avec : ${escapeHtml(c.present.join(', '))}</span>`);
    c.missing.forEach(name => parts.push(`<span class="ing-note ing-no">Sans '${escapeHtml(name)}'</span>`));
    if(!parts.length) return `<span class="ing-note ing-no">Aucun ingrédient de votre liste</span>`;
    return `<div class="ing-notes">${parts.join('')}</div>`;
  }

  // expose
  window.SS = {
    DATA, load, save, getUsers, setUsers, currentUser, setCurrentUser, logout,
    escapeHtml, fmtMin, recipeById, recipes,
    classify, paletteFor, illustratedSvg, illustratedCard, replaceImgWithCard,
    getFavs, toggleFav, isFav, addSeen, getSeen, addComment, getComments,
    getIcons, setupNav, requireUser,
    resolveIngredientIds, ingredientName, ingredientComparison,
    sortByFewestMissing, ingredientBadgesHtml
  };
})();
