window.addEventListener("load", function () {

  // ===== 1. 畫布和畫筆 =====
  const canvas = document.getElementById("game");
  if (!canvas) {
    alert("找不到畫布！請檢查 HTML 有沒有 <canvas id=\"game\">");
    return;
  }
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;

  // ===== 2. 六種球拍（想改手感就改這裡的數字）=====
  // height：球拍長度　maxSpeed：最高移動速度　accel：加速快不快
  // friction：摩擦力（高＝放開按鍵很快停下，擊球時更容易帶動球的軌跡）
  // power：揮擊力道（擊球後球速會乘上這個數字）
  const paddleTypes = [
    { name: "標準型", desc: "什麼都平均，新手首選",       color: "#ffffff", height: 80,  maxSpeed: 6,   accel: 0.9, friction: 0.20, power: 1.05 },
    { name: "輕巧型", desc: "又小又快，但打球比較軟",     color: "#7fd1ff", height: 60,  maxSpeed: 8.5, accel: 1.4, friction: 0.25, power: 1.00 },
    { name: "重型",   desc: "球拍超大，但移動很慢",       color: "#ffb347", height: 110, maxSpeed: 4.5, accel: 0.5, friction: 0.12, power: 1.12 },
    { name: "力量型", desc: "擊球力道大，球速容易變快",   color: "#ff6b6b", height: 85,  maxSpeed: 5,   accel: 0.7, friction: 0.15, power: 1.25 },
    { name: "削球型", desc: "高摩擦，移動中擊球軌跡變化大", color: "#c792ea", height: 75,  maxSpeed: 6,   accel: 1.0, friction: 0.30, power: 1.03 },
    { name: "冰上型", desc: "低摩擦，放開按鍵還會一直滑", color: "#9ef0f0", height: 80,  maxSpeed: 7,   accel: 0.4, friction: 0.04, power: 1.10 }
  ];

  // ===== 3. 遊戲設定 =====
  const ballSpeeds = [{ name: "慢", v: 3.5 }, { name: "中", v: 4.5 }, { name: "快", v: 6 }];
  const winScores = [5, 7, 11];
  const paddleWidth = 10;
  const ballSize = 12;
  const maxBallSpeedX = 15;   // 球左右速度上限，避免快到看不見
  const maxBallSpeedY = 9;    // 球上下速度上限

  // 玩家的選擇（會用 localStorage 記住）
  let leftType = 0, rightType = 0, ballSpeedIdx = 1, winIdx = 0, muted = false;
  loadSettings();

  // 遊戲狀態：menu 主選單 / select 選球拍 / playing 遊戲中 / paused 暫停 / gameover 結束
  let gameState = "menu";
  let leftScore = 0, rightScore = 0, winnerText = "";

  // 兩支球拍：y 是位置，vy 是目前的移動速度
  const left = { x: 20, y: 0, vy: 0 };
  const right = { x: W - 20 - paddleWidth, y: 0, vy: 0 };

  // 球
  let ballX = 0, ballY = 0, ballSpeedX = 0, ballSpeedY = 0;
  let serveTimer = 0;   // 發球前的等待時間（單位：更新次數）

  // ===== 4. 儲存和讀取選擇（只用 localStorage）=====
  function saveSettings() {
    try {
      localStorage.setItem("pongSettings", JSON.stringify({
        leftType: leftType, rightType: rightType,
        ballSpeedIdx: ballSpeedIdx, winIdx: winIdx, muted: muted
      }));
    } catch (e) {}
  }
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem("pongSettings"));
      if (!s) return;
      if (s.leftType < paddleTypes.length) leftType = s.leftType;
      if (s.rightType < paddleTypes.length) rightType = s.rightType;
      if (s.ballSpeedIdx < ballSpeeds.length) ballSpeedIdx = s.ballSpeedIdx;
      if (s.winIdx < winScores.length) winIdx = s.winIdx;
      muted = !!s.muted;
    } catch (e) {}
  }

  // ===== 5. 音效（用瀏覽器內建的 Web Audio 直接產生聲音，不需要音檔）=====
  let audioCtx = null;
  function beep(freq, duration, type, volume) {
    if (muted) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const osc = audioCtx.createOscillator();    // 發聲器
      const gain = audioCtx.createGain();         // 音量控制
      osc.type = type || "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume || 0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {}
  }
  // 連續播放幾個音：notes = [[頻率, 長度, 延遲毫秒], ...]
  function melody(notes) {
    notes.forEach(function (n) {
      setTimeout(function () { beep(n[0], n[1], "triangle", 0.12); }, n[2]);
    });
  }

  // ===== 6. 鍵盤 =====
  const keys = {};
  document.addEventListener("keydown", function (e) {
    const k = e.key.toLowerCase();
    keys[k] = true;
    // 防止方向鍵和空白鍵讓網頁捲動
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) >= 0) e.preventDefault();
    if (e.repeat) return;     // 按住不放時，選單操作只算一次
    handleKey(k);
  });
  document.addEventListener("keyup", function (e) {
    keys[e.key.toLowerCase()] = false;
  });

  // 選單類的按鍵都在這裡處理
  function handleKey(k) {
    if (k === "m") {                       // M：開關音效
      muted = !muted;
      saveSettings();
      beep(520, 0.08);
      return;
    }
    if (gameState === "menu") {
      if (k === "enter") { gameState = "select"; beep(520, 0.08); }
    } else if (gameState === "select") {
      const n = paddleTypes.length;
      if (k === "a") leftType = (leftType + n - 1) % n;          // 左玩家：A / D 換球拍
      else if (k === "d") leftType = (leftType + 1) % n;
      else if (k === "arrowleft") rightType = (rightType + n - 1) % n;   // 右玩家：← / → 換球拍
      else if (k === "arrowright") rightType = (rightType + 1) % n;
      else if (k === "b") ballSpeedIdx = (ballSpeedIdx + 1) % ballSpeeds.length;  // B：球速
      else if (k === "g") winIdx = (winIdx + 1) % winScores.length;               // G：獲勝分數
      else if (k === "escape") { gameState = "menu"; return; }
      else if (k === "enter") { startGame(); return; }
      else return;
      saveSettings();
      beep(520, 0.05);
    } else if (gameState === "playing") {
      if (k === "p") gameState = "paused";
    } else if (gameState === "paused") {
      if (k === "p") gameState = "playing";
      if (k === "escape") gameState = "select";
    } else if (gameState === "gameover") {
      if (k === "enter") gameState = "select";
    }
  }

  // ===== 7. 開始遊戲、發球 =====
  function startGame() {
    leftScore = 0;
    rightScore = 0;
    left.y = H / 2 - paddleTypes[leftType].height / 2;
    right.y = H / 2 - paddleTypes[rightType].height / 2;
    left.vy = 0;
    right.vy = 0;
    resetBall(Math.random() < 0.5 ? 1 : -1);
    gameState = "playing";
    saveSettings();
    beep(660, 0.15);
  }

  // 球回到中間。direction：1 往右發，-1 往左發
  function resetBall(direction) {
    const base = ballSpeeds[ballSpeedIdx].v;
    ballX = W / 2 - ballSize / 2;
    ballY = H / 2 - ballSize / 2;
    ballSpeedX = base * direction;
    ballSpeedY = (Math.random() < 0.5 ? 1 : -1) * base * 0.6;
    serveTimer = 60;    // 約 1 秒後才開始動
  }

  // ===== 8. 球拍移動（有加速度和摩擦力）=====
  function movePaddle(p, type, upPressed, downPressed) {
    if (upPressed) p.vy -= type.accel;         // 按住就加速
    if (downPressed) p.vy += type.accel;
    if (!upPressed && !downPressed) {
      p.vy *= (1 - type.friction);             // 放開：靠摩擦力慢慢停下
      if (Math.abs(p.vy) < 0.1) p.vy = 0;
    }
    p.vy = Math.max(-type.maxSpeed, Math.min(type.maxSpeed, p.vy));   // 不超過最高速度
    p.y += p.vy;
    // 不讓球拍跑出畫面，撞到邊緣就停
    if (p.y < 0) { p.y = 0; p.vy = 0; }
    if (p.y > H - type.height) { p.y = H - type.height; p.vy = 0; }
  }

  // ===== 9. 球打到球拍 =====
  // side：1 是右球拍，-1 是左球拍
  function hitPaddle(p, type, side) {
    // 揮拍力道：擊球瞬間球拍動得越快（0~1），球越快
    const swing = Math.abs(p.vy) / type.maxSpeed;
    let speedX = Math.abs(ballSpeedX) * type.power * (1 + 0.15 * swing);
    speedX = Math.min(speedX, maxBallSpeedX);
    ballSpeedX = -side * speedX;

    // 打在球拍越邊緣，球越斜（-1 最上緣 ~ 1 最下緣）
    let hitPos = ((ballY + ballSize / 2) - (p.y + type.height / 2)) / (type.height / 2);
    hitPos = Math.max(-1, Math.min(1, hitPos));

    // 軌跡改變：擊球位置 + 球拍的移動（摩擦力越高，帶動越多）
    ballSpeedY += hitPos * 1.5 + p.vy * type.friction * 2;
    ballSpeedY = Math.max(-maxBallSpeedY, Math.min(maxBallSpeedY, ballSpeedY));

    beep(300 + swing * 300, 0.08);      // 揮得越用力，聲音越高
  }

  // ===== 10. 更新位置（每秒約 60 次）=====
  function update() {
    const lt = paddleTypes[leftType];
    const rt = paddleTypes[rightType];

    movePaddle(left, lt, keys["w"], keys["s"]);
    movePaddle(right, rt, keys["arrowup"], keys["arrowdown"]);

    // 發球等待中：球先不動
    if (serveTimer > 0) { serveTimer--; return; }

    ballX += ballSpeedX;
    ballY += ballSpeedY;

    // 碰到上牆或下牆：上下方向反過來
    if (ballY <= 0) { ballY = 0; ballSpeedY = Math.abs(ballSpeedY); beep(200, 0.05); }
    if (ballY + ballSize >= H) { ballY = H - ballSize; ballSpeedY = -Math.abs(ballSpeedY); beep(200, 0.05); }

    // 碰到右球拍
    if (ballSpeedX > 0 &&
        ballX + ballSize >= right.x && ballX <= right.x + paddleWidth &&
        ballY + ballSize >= right.y && ballY <= right.y + rt.height) {
      ballX = right.x - ballSize;      // 把球推出球拍，避免卡住
      hitPaddle(right, rt, 1);
    }

    // 碰到左球拍
    if (ballSpeedX < 0 &&
        ballX <= left.x + paddleWidth && ballX + ballSize >= left.x &&
        ballY + ballSize >= left.y && ballY <= left.y + lt.height) {
      ballX = left.x + paddleWidth;
      hitPaddle(left, lt, -1);
    }

    // 球飛出左邊：右邊得分
    if (ballX + ballSize < 0) {
      rightScore++;
      scored("右邊玩家", rightScore, -1);
    }
    // 球飛出右邊：左邊得分
    if (ballX > W) {
      leftScore++;
      scored("左邊玩家", leftScore, 1);
    }
  }

  // 得分後：判斷是否獲勝，沒有就重新發球
  function scored(name, score, nextDirection) {
    if (score >= winScores[winIdx]) {
      winnerText = name;
      gameState = "gameover";
      melody([[523, 0.15, 0], [659, 0.15, 150], [784, 0.15, 300], [1047, 0.3, 450]]);
    } else {
      melody([[440, 0.1, 0], [330, 0.15, 100]]);
      resetBall(nextDirection);
    }
  }

  // ===== 11. 畫面 =====
  function drawMenu() {
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.font = "60px sans-serif";
    ctx.fillText("雙人 Pong", W / 2, 180);
    ctx.font = "22px sans-serif";
    ctx.fillText("左邊：W / S 移動　　右邊：↑ / ↓ 移動", W / 2, 260);
    ctx.fillText("按 Enter 開始", W / 2, 320);
    ctx.font = "16px sans-serif";
    ctx.fillStyle = "#888";
    ctx.fillText("M：開關音效", W / 2, 370);
  }

  // 畫一張球拍資訊卡。x：卡片左邊位置
  function drawCard(x, title, hint, t) {
    const w = 340;
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 70, w, 310);
    ctx.textAlign = "center";
    ctx.fillStyle = "#aaa";
    ctx.font = "16px sans-serif";
    ctx.fillText(title + "（" + hint + "）", x + w / 2, 98);
    ctx.fillStyle = t.color;
    ctx.font = "30px sans-serif";
    ctx.fillText(t.name, x + w / 2, 140);
    ctx.fillStyle = "#ccc";
    ctx.font = "14px sans-serif";
    ctx.fillText(t.desc, x + w / 2, 165);

    // 四條數據：[名稱, 長條比例 0~1, 顯示的數字]
    const stats = [
      ["大小",     t.height / 110,           t.height + ""],
      ["移動速度", t.maxSpeed / 8.5,         t.maxSpeed + ""],
      ["摩擦力",   t.friction / 0.30,        t.friction.toFixed(2)],
      ["揮擊力道", (t.power - 0.9) / 0.4,    "x" + t.power.toFixed(2)]
    ];
    ctx.textAlign = "left";
    stats.forEach(function (s, i) {
      const y = 208 + i * 42;
      ctx.fillStyle = "#ddd";
      ctx.font = "16px sans-serif";
      ctx.fillText(s[0], x + 20, y);
      ctx.fillStyle = "#333";
      ctx.fillRect(x + 100, y - 14, 150, 14);
      ctx.fillStyle = t.color;
      ctx.fillRect(x + 100, y - 14, 150 * Math.max(0, Math.min(1, s[1])), 14);
      ctx.fillStyle = "#ddd";
      ctx.fillText(s[2], x + 265, y);
    });
    ctx.fillStyle = "#777";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("摩擦力高：停得快，擊球更容易改變軌跡", x + w / 2, 365);
  }

  function drawSelect() {
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.font = "30px sans-serif";
    ctx.fillText("選擇球拍", W / 2, 45);
    drawCard(40, "左邊玩家", "A / D 切換", paddleTypes[leftType]);
    drawCard(420, "右邊玩家", "← / → 切換", paddleTypes[rightType]);
    ctx.fillStyle = "white";
    ctx.font = "20px sans-serif";
    ctx.fillText("球速：" + ballSpeeds[ballSpeedIdx].name + "（按 B 切換）　　獲勝分數：" +
                 winScores[winIdx] + "（按 G 切換）", W / 2, 425);
    ctx.fillStyle = "#aaa";
    ctx.font = "18px sans-serif";
    ctx.fillText("按 Enter 開始遊戲　　Esc 回主選單　　M 開關音效", W / 2, 465);
  }

  function drawGame() {
    const lt = paddleTypes[leftType];
    const rt = paddleTypes[rightType];
    ctx.fillStyle = "#555";
    ctx.fillRect(W / 2 - 2, 0, 4, H);                          // 中線
    ctx.fillStyle = lt.color;
    ctx.fillRect(left.x, left.y, paddleWidth, lt.height);      // 左球拍
    ctx.fillStyle = rt.color;
    ctx.fillRect(right.x, right.y, paddleWidth, rt.height);    // 右球拍
    ctx.fillStyle = "white";
    ctx.fillRect(ballX, ballY, ballSize, ballSize);            // 球
    ctx.textAlign = "center";
    ctx.font = "40px sans-serif";
    ctx.fillText(leftScore, W / 4, 70);
    ctx.fillText(rightScore, W * 3 / 4, 70);
    ctx.font = "14px sans-serif";
    ctx.fillStyle = "#888";
    ctx.fillText("先得 " + winScores[winIdx] + " 分獲勝　P 暫停", W / 2, 22);
  }

  // 蓋一層半透明黑幕，再寫標題和說明
  function drawOverlay(title, sub) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.font = "50px sans-serif";
    ctx.fillText(title, W / 2, 220);
    ctx.font = "22px sans-serif";
    ctx.fillText(sub, W / 2, 280);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    if (gameState === "menu") drawMenu();
    else if (gameState === "select") drawSelect();
    else drawGame();
    if (gameState === "paused") drawOverlay("暫停", "按 P 繼續　　Esc 回選球拍");
    if (gameState === "gameover") {
      drawOverlay(winnerText + " 獲勝！", "比分 " + leftScore + " : " + rightScore + "　　按 Enter 回選球拍");
    }
    if (muted) {
      ctx.fillStyle = "#888";
      ctx.font = "14px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("音效：關", W - 10, H - 10);
    }
  }

  // ===== 12. 主迴圈 =====
  // 用「固定每秒 60 次」更新，這樣高更新率的螢幕上，遊戲速度也不會變快
  let lastTime = 0;
  let accumulated = 0;
  const STEP = 1000 / 60;

  function loop(time) {
    accumulated += time - lastTime;
    lastTime = time;
    if (accumulated > 100) accumulated = 100;    // 切換分頁回來時，避免一次補太多
    while (accumulated >= STEP) {
      if (gameState === "playing") update();
      accumulated -= STEP;
    }
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(function (t) {
    lastTime = t;
    requestAnimationFrame(loop);
  });

});