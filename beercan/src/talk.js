// What people say, in a bubble over their heads. Press E beside someone and they turn and talk; each press is the next
// thing they have to say. They also speak up when you run into them, nearly run them over, or pick a fight.
'use strict';

const Talk = (() => {
  const LINES = {
    chat: [
      ['Hey! You just get here?', 'Grab a spot by the slide before it fills up.'], ['Water’s perfect today.', 'Sandbar’s knee deep for ages, then it drops right off.'], ['You came over by boat?', 'Everybody does. That’s half the fun.'],
      ['Have you done the slide yet?', 'Left lane’s faster. Don’t tell my brother.'], ['See that lookout up in the trees?', 'Go up. You can see the whole island from there.'], ['I’ve been in this exact spot since ten.', 'No regrets.'],
      ['Watch the rocks out west.', 'There are gaps between them if you take it slow.'], ['That four-wheeler’s just sitting there.', 'I’m not saying take it. I’m saying the key’s in it.'], ['Is that helicopter yours?', 'No? Then I’d stop looking at it like that.'],
      ['We lost a flip-flop somewhere by the dock.', 'If you see it, it’s a left one.'], ['The jet skis are way too much fun.', 'Hold on in the turns.'], ['Sunset here is unreal.', 'Everybody goes quiet for about a minute. Then the music comes back on.'],
      ['My cooler, my rules.', 'Okay, one. You look thirsty.'], ['You ever walk out along the Y?', 'All the way to the tip. Best seat on the bay.'], ['Boardwalk’s cooler than the sand.', 'Learned that one barefoot.'], ['Saw a dolphin off the east side this morning.', 'Two, maybe. One might have been a paddleboard.'],
      ['Do I know you?', 'You’ve got one of those faces.'], ['We tied up three boats together out there.', 'Took longer to untangle than to get here.'], ['Is it Saturday?', 'Feels like Saturday.'], ['Careful out there, people drive like nobody’s in the water.', 'Present company excluded. Probably.'],
    ],
    dodge: ['Whoa!', 'Watch it!', 'Hey, slow down!', 'Are you serious?', 'Easy!'], wet: ['Well, I’m wet now.', 'Really?', 'My phone was in that pocket.', 'Blegh. Salty.'],
    hit: ['What was that?!', 'You need to look where you’re going!', 'Ow. Okay. Ow.', 'I felt that one.', 'Unbelievable.', 'You could’ve honked!'], angry: ['Oh, it’s like that?', 'Alright. Come here.', 'You want to go? Let’s go.'],
    bump: ['Excuse you.', 'Hey!', 'Easy, big guy.', 'Plenty of beach, pal.'], fight: ['Oh, you picked the wrong day.', 'Seriously? Fine.', 'My turn.', 'Okay, tough guy.'], won: ['Stay down.', 'Told you.', 'And the crowd goes wild.', 'Walk it off.'], lost: ['Okay, okay! You win.', 'I’m good. I’m good.', 'Not worth it, man.'], watch: ['Fight! Fight!', 'Oh, here we go.', 'Somebody film this!', 'Break it up, you two!'], ran: ['Yeah, keep walking!', 'That’s what I thought.'],
  };
  const pick = a => a[Math.floor(Math.random() * a.length)], live = [], v = new THREE.Vector3();
  function say(who, text, secs = 3.4) {
    let b = live.find(b => b.who === who); if (!b) { if (live.length > 3) live.shift().el.remove(); b = { who, el: document.createElement('div') }; b.el.className = 'say'; document.body.append(b.el); live.push(b); }
    b.el.replaceChildren(); if (who.name && secs > 3) { const n = document.createElement('b'); n.textContent = who.name; b.el.append(n); } b.el.append(text); b.t = secs;
  }
  // the next thing this person has to say
  function chat(w) { const L = LINES.chat[w.said % LINES.chat.length]; w.beat = w.beat || 0; const text = w.beaten ? pick(LINES.lost) : L[w.beat]; say(w, text, 4.6); if (!w.beaten && ++w.beat >= L.length) { w.beat = 0; w.said++; } }
  function update(dt) {
    const put = [];
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i]; b.t -= dt; v.set(b.who.x, b.who.y + (b.who.fly ? 0.9 : b.who.swim ? 0.75 : 2.02), b.who.z); const d = v.distanceTo(World.camera.position); v.project(World.camera); const off = v.z > 1 || d > 45 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.2;
      if (b.t <= 0) { b.el.remove(); live.splice(i, 1); continue; } b.el.hidden = off; if (!off) { const W = innerWidth, hw = b.el.offsetWidth / 2 + 8; const x = Math.max(hw, Math.min(W - hw, (v.x + 1) / 2 * W)), h = b.el.offsetHeight + 6; let y = Math.max(70, (1 - v.y) / 2 * innerHeight); for (const o of put) if (Math.abs(o.x - x) < o.hw + hw - 8 && Math.abs(o.y - y) < Math.max(o.h, h)) y = o.y - o.h; put.push({ x, y, hw, h }); b.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`; b.el.style.opacity = Math.min(1, b.t * 3); }
    }
  }
  return { LINES, say, chat, update, pick, clear() { for (const b of live.splice(0)) b.el.remove(); } };
})();
