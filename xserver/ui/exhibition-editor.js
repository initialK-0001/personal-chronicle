// The post draft owns the ordered IDs. The picker only caches public labels.
export function mountExhibitionEditor(post, save, request) {
    const section = document.querySelector('#roomSettings');
    const toggle = section.querySelector('#isRoom');
    const panel = section.querySelector('#roomPanel');
    const search = panel.querySelector('input');
    const order = panel.querySelector('ol');
    const matches = panel.querySelector('#roomMatches');
    const status = panel.querySelector('[role=status]');
    const more = panel.querySelector('#roomMore');
    let catalog = new Map(), loaded = false, pending = false, limit = 20;

    function button(text, action, disabled = false) {
        const el = document.createElement('button');
        el.type = 'button';
        el.textContent = text;
        el.disabled = disabled;
        el.onclick = action;
        return el;
    }
    function change(items) {
        post.exhibition = items;
        save();
        render();
    }
    function render() {
        toggle.checked = Array.isArray(post.exhibition);
        panel.hidden = !toggle.checked;
        order.replaceChildren();
        matches.replaceChildren();
        if (!toggle.checked) return;
        const items = post.exhibition;
        items.forEach((id, i) => {
            const row = document.createElement('li');
            row.append(catalog.get(id)?.label || (loaded ? '現在は公開されていない投稿' : '投稿を読み込み中'));
            function move(to) {
                const next = [...items];
                [next[i], next[to]] = [next[to], next[i]];
                change(next);
            }
            row.append(button('上へ', () => move(i-1), i===0), button('下へ', () => move(i+1), i===items.length-1),
                button('外す', () => change(items.filter(key => key !== id))));
            order.append(row);
        });
        const q = search.value.trim().toLocaleLowerCase();
        const chosen = new Set([post.id, ...items]);
        let count = 0;
        for (const entry of catalog.values()) {
            if (chosen.has(entry.id) || !entry.search.includes(q)) continue;
            if (++count > limit) break;
            const row = document.createElement('div');
            row.append(entry.label, button('追加', () => change([...items, entry.id])));
            matches.append(row);
        }
        more.hidden = count <= limit;
        if (loaded) status.textContent = count ? '' : '該当する公開投稿はありません';
    }
    async function load() {
        if (loaded || pending || !toggle.checked) return;
        pending = true;
        status.textContent = '公開投稿を読み込み中';
        try {
            const {posts} = await request('/api/admin/exhibition-candidates');
            catalog = new Map(posts.map(p => [p.id, {...p, search:[p.label,...p.tags].join(' ').toLocaleLowerCase()}]));
            loaded = true;
        } catch (e) {
            status.textContent = e.message + ' ';
            status.append(button('再読み込み', load));
        } finally {
            pending = false;
            render();
        }
    }
    toggle.onchange = () => {
        if (toggle.checked) post.exhibition = [];
        else if (post.exhibition?.length && !window.confirm('この投稿の展示順を解除しますか')) {
            toggle.checked = true;
            return;
        } else delete post.exhibition;
        save();
        render();
        load();
    };
    more.onclick = () => { limit += 20; render(); };
    search.oninput = () => { limit = 20; render(); };
    section.open = Array.isArray(post.exhibition);
    render();
    if (section.open) load();
    return () => {
        const preview = document.createElement('section');
        if (!Array.isArray(post.exhibition)) return preview;
        const title = document.createElement('h2');
        title.textContent = '展示順';
        const list = document.createElement('ol');
        for (const id of post.exhibition) {
            const item = document.createElement('li');
            item.textContent = catalog.get(id)?.label || (loaded ? '現在は公開されていない投稿' : '投稿を読み込み中');
            list.append(item);
        }
        preview.append(title,list);
        return preview;
    };
}
