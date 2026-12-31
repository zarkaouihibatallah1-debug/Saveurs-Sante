(function(){
  SS.setupNav();
  const icons = SS.getIcons();
  let selectedIcon = icons[0] ? icons[0].id : 'photo1';

  const authView = document.getElementById('authView');
  const profileView = document.getElementById('profileView');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginMsg = document.getElementById('loginMsg');
  const regMsg = document.getElementById('regMsg');

  function showMsg(el, text, type){
    el.className = 'notice ' + (type||'');
    el.textContent = text;
    el.classList.remove('hidden');
  }
  function hideMsg(el){ el.classList.add('hidden'); el.textContent=''; }

  // tabs
  document.querySelectorAll('[data-auth-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-auth-tab]').forEach(b => b.classList.toggle('active', b===btn));
      const tab = btn.dataset.authTab;
      loginForm.classList.toggle('hidden', tab !== 'login');
      registerForm.classList.toggle('hidden', tab !== 'register');
      hideMsg(loginMsg); hideMsg(regMsg);
    });
  });

  function renderIconPicker(containerId, currentId, onPick){
    const box = document.getElementById(containerId);
    box.innerHTML = icons.map(ic => `
      <button type="button" class="icon-pick ${ic.id===currentId?'active':''}" data-icon="${ic.id}" title="${SS.escapeHtml(ic.label)}">
        <img src="${ic.src}" alt="${SS.escapeHtml(ic.label)}">
      </button>`).join('');
    box.querySelectorAll('[data-icon]').forEach(btn => {
      btn.addEventListener('click', () => {
        onPick(btn.dataset.icon);
        renderIconPicker(containerId, btn.dataset.icon, onPick);
      });
    });
  }

  renderIconPicker('registerIcons', selectedIcon, (id) => { selectedIcon = id; });

  function getNext(){
    const p = new URLSearchParams(location.search);
    const next = p.get('next');
    // only allow local pages
    if(next && /^[a-zA-Z0-9_\-]+\.html(\?.*)?$/.test(next)) return next;
    return null;
  }

  registerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    hideMsg(regMsg);
    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim().toLowerCase();
    const pass = document.getElementById('regPass').value;
    if(!name || !email || !pass){ showMsg(regMsg, 'Veuillez remplir tous les champs.', 'error'); return; }
    const users = SS.getUsers();
    if(users.find(u => u.email === email)){ showMsg(regMsg, 'Un compte existe déjà avec cet e-mail.', 'error'); return; }
    const user = { name, email, pass, icon: selectedIcon, created: new Date().toISOString().slice(0,10) };
    users.push(user);
    SS.setUsers(users);
    SS.setCurrentUser({name, email, icon:selectedIcon});
    showMsg(regMsg, 'Compte créé avec succès.', 'success');
    const next = getNext();
    setTimeout(() => { location.href = next || 'compte.html'; }, 400);
  });

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    hideMsg(loginMsg);
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    const pass = document.getElementById('loginPass').value;
    const users = SS.getUsers();
    const user = users.find(u => u.email === email && u.pass === pass);
    if(!user){ showMsg(loginMsg, 'E-mail ou mot de passe incorrect.', 'error'); return; }
    SS.setCurrentUser({name:user.name, email:user.email, icon:user.icon || selectedIcon});
    const next = getNext();
    location.href = next || 'compte.html';
  });

  function renderProfile(){
    const user = SS.currentUser();
    if(!user){
      authView.classList.remove('hidden');
      profileView.classList.add('hidden');
      return;
    }
    authView.classList.add('hidden');
    profileView.classList.remove('hidden');

    const icon = icons.find(i => i.id === user.icon) || icons[0];
    document.getElementById('profileAvatar').innerHTML = icon ? `<img src="${icon.src}" alt="Avatar">` : '☺';
    document.getElementById('profileName').textContent = user.name || 'Utilisateur';
    document.getElementById('profileEmail').textContent = user.email;

    renderIconPicker('profileIcons', user.icon, (id) => {
      const u = SS.currentUser();
      u.icon = id;
      SS.setCurrentUser(u);
      // also update stored user
      const users = SS.getUsers();
      const idx = users.findIndex(x => x.email === u.email);
      if(idx >= 0){ users[idx].icon = id; SS.setUsers(users); }
      renderProfile();
    });

    // favorites
    const favIds = SS.getFavs(user.email);
    const favList = document.getElementById('favList');
    if(!favIds.length){
      favList.innerHTML = '<li><span>Aucun favori pour le moment.</span></li>';
    } else {
      favList.innerHTML = favIds.map(id => {
        const r = SS.recipeById(id);
        if(!r) return '';
        return `<li><a href="recette.html?id=${r.id_recette}">${SS.escapeHtml(r.titre)}</a><button class="fav-remove" data-remove-fav="${r.id_recette}" type="button">Retirer</button></li>`;
      }).join('');
      favList.querySelectorAll('[data-remove-fav]').forEach(btn => {
        btn.addEventListener('click', () => { SS.toggleFav(user.email, Number(btn.dataset.removeFav)); renderProfile(); });
      });
    }

    // seen
    const seen = SS.getSeen(user.email);
    const seenList = document.getElementById('seenList');
    if(!seen.length){
      seenList.innerHTML = '<li><span>Aucun plat découvert pour le moment.</span></li>';
    } else {
      seenList.innerHTML = seen.map(s => {
        const r = SS.recipeById(s.id);
        if(!r) return '';
        return `<li><a href="recette.html?id=${r.id_recette}&from=choisir">${SS.escapeHtml(r.titre)}</a><span style="color:#7a7a6a;font-size:.85rem;">${SS.escapeHtml(s.date||'')}</span></li>`;
      }).join('');
    }

    // comments
    const comments = SS.getComments(user.email);
    const commentList = document.getElementById('commentList');
    if(!comments.length){
      commentList.innerHTML = '<li><span>Aucun commentaire pour le moment.</span></li>';
    } else {
      commentList.innerHTML = comments.map(c => {
        return `<li style="display:block;">
          <div style="display:flex;justify-content:space-between;gap:10px;">
            <a href="recette.html?id=${c.id_recette}">${SS.escapeHtml(c.titre || 'Recette')}</a>
            <span style="color:#7a7a6a;font-size:.85rem;">${SS.escapeHtml(String(c.note))}/10</span>
          </div>
          ${c.text ? `<div style="color:#6f675d;font-size:.9rem;margin-top:6px;">${SS.escapeHtml(c.text)}</div>` : ''}
          <div style="color:#9a9083;font-size:.8rem;margin-top:6px;">${SS.escapeHtml(c.date||'')}</div>
        </li>`;
      }).join('');
    }
  }

  document.getElementById('logoutBtn').addEventListener('click', () => {
    SS.logout();
    renderProfile();
    SS.setupNav();
  });

  renderProfile();
})();
