const $ = id => document.getElementById(id);

let socket;
let peer;
let localStream;
let dataChannel;
let connected = false;
let roomId;
let userId;

const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];

chrome.storage.local.get(["chatName", "chatServer", "chatRoom"], saved => {
  $("name").value = saved.chatName || "";
  $("server").value = saved.chatServer || "";
  $("room").value = saved.chatRoom || "";
});

function addMessage(text, kind = "") {
  const element = document.createElement("div");
  element.className = `message ${kind}`;
  element.textContent = text;
  $("messages").appendChild(element);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function createPeer() {
  if (peer) peer.close();
  peer = new RTCPeerConnection({ iceServers });

  peer.onicecandidate = event => {
    if (event.candidate) {
      socket.send(JSON.stringify({ type: "ice", candidate: event.candidate }));
    }
  };

  peer.ontrack = event => {
    $("remoteAudio").srcObject = event.streams[0];
  };

  peer.onconnectionstatechange = () => {
    $("status").textContent = peer.connectionState === "connected"
      ? "Вызов установлен"
      : peer.connectionState;
  };

  if (localStream) {
    localStream.getTracks().forEach(track => peer.addTrack(track, localStream));
  }
}

function setupDataChannel(channel) {
  dataChannel = channel;
  dataChannel.onopen = () => {
    connected = true;
    $("status").textContent = "Чат подключён";
  };
  dataChannel.onclose = () => { connected = false; };
  dataChannel.onmessage = event => {
    const message = JSON.parse(event.data);
    addMessage(`${message.userId}: ${message.text}`);
  };
}

async function startCall() {
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  createPeer();
  const offer = await peer.createOffer();
  await peer.setLocalDescription(offer);
  socket.send(JSON.stringify({ type: "offer", sdp: peer.localDescription }));
  $("call").hidden = true;
  $("hangup").hidden = false;
}

async function answerCall() {
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  createPeer();
  $("call").hidden = true;
  $("hangup").hidden = false;
}

$("connect").addEventListener("click", () => {
  userId = $("name").value.trim();
  roomId = $("room").value.trim();
  const server = $("server").value.trim().replace(/\/$/, "");

  if (!userId || !roomId || !server) {
    alert("Заполните имя, сервер и код комнаты");
    return;
  }

  chrome.storage.local.set({ chatName: userId, chatServer: server, chatRoom: roomId });
  $("setup").hidden = true;
  $("chat").hidden = false;

  socket = new WebSocket(server);

  socket.onopen = () => {
    socket.send(JSON.stringify({ type: "join", roomId, userId }));
    $("status").textContent = "Ожидание собеседника";
  };

  socket.onmessage = async event => {
    const message = JSON.parse(event.data);

    if (message.type === "members") {
      if (message.members.length) $("status").textContent = "Собеседник в комнате";
    } else if (message.type === "peer_joined") {
      $("status").textContent = `${message.userId} в комнате`;
    } else if (message.type === "peer_left") {
      $("status").textContent = `${message.userId} вышел`;
    } else if (message.type === "offer") {
      await answerCall();
      await peer.setRemoteDescription(message.sdp);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      socket.send(JSON.stringify({ type: "answer", sdp: peer.localDescription }));
    } else if (message.type === "answer") {
      await peer.setRemoteDescription(message.sdp);
    } else if (message.type === "ice") {
      if (peer && message.candidate) await peer.addIceCandidate(message.candidate);
    } else if (message.type === "chat") {
      addMessage(`${message.userId}: ${message.text}`);
    }
  };

  socket.onclose = () => $("status").textContent = "Соединение закрыто";
  socket.onerror = () => $("status").textContent = "Ошибка соединения";
});

$("messageForm").addEventListener("submit", event => {
  event.prevent => {};
});

$("messageForm").onsubmit = event => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  socket.send(JSON.stringify({ type: "chat", text }));
  addMessage(`${userId}: ${text}`, "mine");
  $("message").value = "";
};

$("call").addEventListener("click", startCall);

$("hangup").addEventListener("click", () => {
  if (peer) peer.close();
  peer = null;
  if (localStream) localStream.getTracks().forEach(track => track.stop());
  localStream = null;
  $("remoteAudio").srcObject = null;
  $("call").hidden = false;
  $("hangup").hidden = true;
  $("status").textContent = "Чат подключён";
});
