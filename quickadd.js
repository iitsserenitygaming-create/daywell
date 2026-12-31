/* Daywell Quick Add: one button, from anywhere. Tasks and thoughts are typed right here;
 * everything else opens the section's own editor, so there is only one way each thing is saved. */
DW.quick = (() => {
  const { $, el, icon, uid, errText, todayId } = DW;
  let mode = null; // 'task' | 'dump'
  const ACTIONS = [
    ['task', 'Task', 'tasks'], ['dump', 'Thought', 'dump'], ['event', 'Calendar', 'calendar'], ['journal', 'Journal', 'pen'],
    ['mood', 'Mood', 'smile'], ['habit', 'Habit', 'routines'], ['goal', 'Goal', 'goals'], ['win', 'Win', 'wins'],
    ['meal', 'Meal', 'meals'], ['workout', 'Workout', 'fitness'], ['grocery', 'Groceries', 'groceries'], ['recipe', 'Recipe', 'recipes'], ['book', 'Book', 'books'], ['trip', 'Trip', 'trip'], ['bucket', 'Bucket list', 'bucket'],
  ];

  function open() {
    pick(null);
    $('#quickDialog').showModal();
  }
  function pick(m) {
    mode = m;
    $('#quickGrid').hidden = !!m;
    $('#quickForm').hidden = !m;
    $('#quickTitle').textContent = m === 'task' ? 'New task' : m === 'dump' ? 'What’s on your mind?' : 'Quick add';
    $('#qDateWrap').hidden = m !== 'task';
    $('#qMsg').textContent = '';
    if (m) { $('#qText').value = ''; $('#qDate').value = todayId(); $('#qText').focus(); }
  }

  async function run(what) {
    if (what === 'task' || what === 'dump') { pick(what); return; }
    $('#quickDialog').close();
    const app = DW.app;
    if (what === 'journal') return app.openDay(todayId(), app.lastJournalTab());
    if (what === 'mood') { await DW.home.ensure('checkin'); app.setTab('home'); return; }
    if (what === 'event') { app.setTab('calendar'); return DW.calendar.addOn(todayId()); }
    if (what === 'habit') { app.setTab('routines'); await DW.routines.show(); return DW.routines.add(); }
    if (what === 'goal') { app.setTab('goals'); await DW.goals.show(); return DW.goals.add(); }
    if (what === 'meal') { app.setTab('meals'); return DW.meals.add(); }
    if (what === 'workout') { app.setTab('fitness'); return DW.fitness.add(); }
    if (what === 'grocery') { app.setTab('groceries'); return; }
    if (what === 'trip') { DW.trips.goTo(); return DW.trips.create(); }
    if (what === 'bucket') { DW.trips.goTo(); return DW.trips.addBucket(); }
    if (what === 'book') { app.setTab('books'); return DW.books.add(); }
    if (what === 'recipe') { app.setTab('recipes'); return DW.recipes.edit(); }
    if (what === 'win') { app.setTab('wins'); await DW.wins.show(); return DW.wins.add(); }
  }

  async function save(e) {
    e.preventDefault();
    const text = $('#qText').value.trim();
    if (!text) { $('#qMsg').textContent = '⚠︎ Write a few words first.'; return; }
    try {
      if (mode === 'task') {
        const date = $('#qDate').value;
        if (!DW.isDayId(date)) { $('#qMsg').textContent = '⚠︎ Pick a date.'; return; }
        await DW.app.updateDay(date, d => { d.tasks.push({ id: uid(), title: text.replace(/\s*\n\s*/g, ' '), done: false, top: false }); });
      } else await DW.dump.add(text);
      $('#quickDialog').close();
      DW.app.refresh();
    } catch (err) { $('#qMsg').textContent = '⚠︎ Not saved: ' + errText(err); }
  }

  function init() {
    $('#quickGrid').replaceChildren(...ACTIONS.map(([k, label, ic]) => el('button', { type: 'button', onclick: () => run(k) }, [icon(ic), label])));
    $('#quickBtn').prepend(icon('plus'));
    $('#quickBtn').addEventListener('click', () => { DW.app.closeSidebar(); open(); });
    $('#quickForm').addEventListener('submit', save);
    $('#qCancel').addEventListener('click', () => pick(null));
  }
  return { init, open, run };
})();
