const ONLINE_REFRESH_MS = 15_000;
const MATCH_REFRESH_MS = 2_000;

function firstRow(data) {
  return Array.isArray(data) ? data[0] ?? null : data ?? null;
}

export class MinigameOnline {
  constructor(client, userId, handlers) {
    this.client = client;
    this.userId = userId;
    this.handlers = handlers;
    this.onlineTimer = undefined;
    this.matchTimer = undefined;
    this.queueMatchId = null;
    this.activeMatchId = null;
    this.opponentId = null;
    this.channel = null;
    this.channelReady = false;
  }

  start() {
    void this.refreshOnlinePlayers().catch((error) => {
      this.reportError("Không tải được danh sách người chơi online.", error);
    });
    this.onlineTimer = window.setInterval(() => {
      void this.refreshOnlinePlayers().catch((error) => {
        this.reportError("Không tải được danh sách người chơi online.", error);
      });
    }, ONLINE_REFRESH_MS);
  }

  stop() {
    window.clearInterval(this.onlineTimer);
    window.clearInterval(this.matchTimer);
    this.onlineTimer = undefined;
    this.matchTimer = undefined;
    this.queueMatchId = null;
    this.activeMatchId = null;
    this.opponentId = null;
    this.removeMatchChannel();
  }

  async refreshOnlinePlayers() {
    const { data, error } = await this.client.rpc("get_minigame_online_players");
    if (error) {
      this.reportError("Không tải được danh sách người chơi online.", error);
      return;
    }
    this.handlers.onOnlinePlayers(Array.isArray(data) ? data : []);
  }

  async joinQueue(gameId) {
    if (this.queueMatchId || this.activeMatchId) {
      throw new Error("Bạn đang ở trong hàng chờ hoặc một trận đấu.");
    }

    const { data, error } = await this.client.rpc("join_minigame_queue", {
      p_game_id: gameId,
    });
    if (error) throw error;

    const ticket = firstRow(data);
    if (!ticket?.match_id) {
      throw new Error("Máy chủ không trả về mã hàng chờ.");
    }

    this.queueMatchId = ticket.match_id;
    this.handlers.onQueueStatus({
      status: ticket.status,
      gameId: ticket.game_id,
    });
    this.startMatchPolling();
    await this.refreshMatch();
  }

  async cancelQueue() {
    if (!this.queueMatchId) return;

    const matchId = this.queueMatchId;
    const { data, error } = await this.client.rpc("leave_minigame_queue", {
      p_match_id: matchId,
    });
    if (error) throw error;

    if (data !== true) {
      await this.refreshMatch();
      return;
    }

    this.queueMatchId = null;
    window.clearInterval(this.matchTimer);
    this.matchTimer = undefined;
    this.handlers.onQueueStatus({ status: "cancelled" });
  }

  async refreshMatch() {
    const matchId = this.activeMatchId || this.queueMatchId;
    if (!matchId) return;

    const { data, error } = await this.client.rpc("get_minigame_match", {
      p_match_id: matchId,
    });
    if (error) {
      this.reportError("Không đồng bộ được trạng thái trận đấu.", error);
      return;
    }

    const match = firstRow(data);
    if (!match) {
      this.reportError("Không tìm thấy trận đấu hoặc quyền truy cập đã hết hạn.");
      return;
    }

    if (match.status === "waiting") {
      this.queueMatchId = match.match_id;
      this.handlers.onQueueStatus({
        status: "waiting",
        gameId: match.game_id,
      });
      return;
    }

    if (match.status === "active") {
      if (this.activeMatchId !== match.match_id) {
        this.activateMatch(match);
      } else {
        this.handlers.onMatchUpdate(match);
      }
      return;
    }

    this.queueMatchId = null;
    this.activeMatchId = null;
    this.opponentId = null;
    window.clearInterval(this.matchTimer);
    this.matchTimer = undefined;
    this.removeMatchChannel();
    this.handlers.onMatchFinished(match);
  }

  startMatchPolling() {
    if (this.matchTimer !== undefined) return;
    this.matchTimer = window.setInterval(() => {
      void this.refreshMatch().catch((error) => {
        this.reportError("Không đồng bộ được trạng thái trận đấu.", error);
      });
    }, MATCH_REFRESH_MS);
  }

  activateMatch(match) {
    this.queueMatchId = null;
    this.activeMatchId = match.match_id;
    this.opponentId =
      match.player_one_id === this.userId ? match.player_two_id : match.player_one_id;
    this.openMatchChannel();
    this.handlers.onMatchFound({
      ...match,
      opponent_id: this.opponentId,
      opponent_name:
        match.player_one_id === this.userId
          ? match.player_two_name
          : match.player_one_name,
    });
  }

  openMatchChannel() {
    this.removeMatchChannel();
    this.channelReady = false;
    this.channel = this.client
      .channel(`minigame-match:${this.activeMatchId}`, {
        config: { private: true },
      })
      .on("broadcast", { event: "progress" }, ({ payload }) => {
        if (
          payload?.playerId !== this.opponentId ||
          !Number.isSafeInteger(payload.score) ||
          payload.score < 0 ||
          payload.score > 2_000_000_000 ||
          !Number.isSafeInteger(payload.round) ||
          payload.round < 0 ||
          typeof payload.finished !== "boolean"
        ) {
          return;
        }
        this.handlers.onOpponentProgress(payload);
      })
      .subscribe((status, error) => {
        this.handlers.onMatchConnection(status, error);
        if (status === "SUBSCRIBED") {
          this.channelReady = true;
          void this.sendProgress({ score: 0, round: 0, finished: false });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          this.channelReady = false;
          this.reportError("Không kết nối được kênh trực tiếp của trận đấu.", error);
        }
      });
  }

  async sendProgress({ score, round, finished }) {
    if (!this.channel || !this.channelReady || !this.activeMatchId) return;

    try {
      const status = await this.channel.send({
        type: "broadcast",
        event: "progress",
        payload: { playerId: this.userId, score, round, finished },
      });
      if (status !== "ok") {
        throw new Error(`Realtime broadcast returned "${status}".`);
      }
    } catch (error) {
      this.channelReady = false;
      this.reportError("Không gửi được tiến độ cho đối thủ.", error);
    }
  }

  async submitResult(score) {
    if (!this.activeMatchId) return;

    const { error } = await this.client.rpc("submit_minigame_match_result", {
      p_match_id: this.activeMatchId,
      p_score: score,
    });
    if (error) throw error;

    await this.sendProgress({ score, round: 0, finished: true });
    await this.refreshMatch();
  }

  removeMatchChannel() {
    this.channelReady = false;
    if (!this.channel) return;
    const channel = this.channel;
    this.channel = null;
    void this.client.removeChannel(channel).catch((error) => {
      this.reportError("Không đóng được kênh trận đấu.", error);
    });
  }

  reportError(message, error) {
    if (error) console.error(message, error);
    this.handlers.onError(message);
  }
}
