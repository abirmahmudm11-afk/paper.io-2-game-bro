import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { ARENA_THEMES, GAME_MODES } from '../game/catalog.ts';
import { computeAISteering } from '../game/ai.ts';
import {
  ARENA_SIZE,
  CELL_SIZE,
  GRID_SIZE,
  TOTAL_PLAYABLE_CELLS,
  TerritoryGrid,
  clamp,
  clampToArena,
  pointToSegmentDistSq,
  rotateTowards,
} from '../game/territory.ts';
import type { ArenaThemeId, GameModeId, SimPlayer } from '../game/types.ts';

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  name: string;
  skinId: string;
  roomCode: string | null;
  reconnectToken: string;
}

interface OnlineRoom {
  code: string;
  hostId: string;
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  isPrivate: boolean;
  status: 'lobby' | 'playing' | 'finished';
  clientIds: Set<string>;
  grid: TerritoryGrid;
  players: Map<string, SimPlayer>;
  aiBots: SimPlayer[];
  elapsedSec: number;
  timeLeftSec: number;
  tickInterval: NodeJS.Timeout | null;
  nextSlot: number;
  createdAt: number;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function encodeRLE(cells: Uint8Array): number[] {
  const rle: number[] = [];
  if (cells.length === 0) return rle;
  let current = cells[0];
  let count = 1;
  for (let i = 1; i < cells.length; i++) {
    if (cells[i] === current) {
      count++;
    } else {
      rle.push(current, count);
      current = cells[i];
      count = 1;
    }
  }
  rle.push(current, count);
  return rle;
}

export class AuthoritativeMultiplayerServer {
  private readonly wss: WebSocketServer;
  private readonly clients = new Map<string, ConnectedClient>();
  private readonly rooms = new Map<string, OnlineRoom>();
  private readonly reconnectMap = new Map<string, { roomCode: string; playerId: string; name: string }>();

  constructor(httpServer: Server) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
  }

  public getStats() {
    let activeMatches = 0;
    for (const r of this.rooms.values()) {
      if (r.status === 'playing') activeMatches++;
    }
    return {
      connectedClients: this.clients.size,
      activeRooms: this.rooms.size,
      activeMatches,
    };
  }

  public getRoomSummaries() {
    return Array.from(this.rooms.values()).map((r) => ({
      code: r.code,
      modeId: r.modeId,
      arenaId: r.arenaId,
      isPrivate: r.isPrivate,
      status: r.status,
      playerCount: r.clientIds.size,
      createdAt: r.createdAt,
    }));
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcastRoom(room: OnlineRoom, payload: unknown): void {
    const raw = JSON.stringify(payload);
    for (const cid of room.clientIds) {
      const client = this.clients.get(cid);
      if (client && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(raw);
      }
    }
  }

  private handleConnection(ws: WebSocket, _req: IncomingMessage): void {
    const clientId = `mp_${crypto.randomBytes(5).toString('hex')}`;
    const reconnectToken = crypto.randomBytes(8).toString('hex');
    const client: ConnectedClient = {
      id: clientId,
      ws,
      name: 'Player',
      skinId: 'skin_0',
      roomCode: null,
      reconnectToken,
    };
    this.clients.set(clientId, client);
    this.send(ws, { type: 'welcome', clientId, reconnectToken });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data));
        this.handleMessage(client, msg);
      } catch {
        this.send(ws, { type: 'error', message: 'Invalid packet format' });
      }
    });

    ws.on('close', () => {
      this.leaveCurrentRoom(client);
      this.clients.delete(clientId);
    });
  }

  private handleMessage(client: ConnectedClient, msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'ping') {
      this.send(client.ws, { type: 'pong', ts: Date.now() });
      return;
    }

    if (type === 'create_room') {
      this.leaveCurrentRoom(client);
      client.name = String(msg.name || 'Player').slice(0, 18);
      client.skinId = String(msg.skinId || 'skin_0');
      const arenaId = (ARENA_THEMES[msg.arenaId as ArenaThemeId] ? msg.arenaId : 'ocean') as ArenaThemeId;
      const modeId = (GAME_MODES[msg.modeId as GameModeId] ? msg.modeId : 'private_room') as GameModeId;
      const isPrivate = msg.isPrivate !== false;

      let code = generateRoomCode();
      while (this.rooms.has(code)) code = generateRoomCode();

      const room: OnlineRoom = {
        code,
        hostId: client.id,
        modeId,
        arenaId,
        isPrivate,
        status: 'lobby',
        clientIds: new Set([client.id]),
        grid: new TerritoryGrid(),
        players: new Map(),
        aiBots: [],
        elapsedSec: 0,
        timeLeftSec: 120,
        tickInterval: null,
        nextSlot: 1,
        createdAt: Date.now(),
      };
      this.rooms.set(code, room);
      client.roomCode = code;
      this.reconnectMap.set(client.reconnectToken, {
        roomCode: code,
        playerId: client.id,
        name: client.name,
      });
      this.emitLobbyState(room);
      return;
    }

    if (type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        this.send(client.ws, { type: 'error', message: `Room ${code} not found` });
        return;
      }
      if (room.clientIds.size >= 8) {
        this.send(client.ws, { type: 'error', message: 'Room is full' });
        return;
      }
      this.leaveCurrentRoom(client);
      client.name = String(msg.name || 'Player').slice(0, 18);
      client.skinId = String(msg.skinId || 'skin_0');
      client.roomCode = code;
      room.clientIds.add(client.id);
      if (room.status === 'playing') {
        this.spawnHumanInRoom(room, client);
      }
      this.emitLobbyState(room);
      return;
    }

    if (type === 'quick_match') {
      client.name = String(msg.name || 'Player').slice(0, 18);
      client.skinId = String(msg.skinId || 'skin_0');
      let targetRoom: OnlineRoom | null = null;
      for (const r of this.rooms.values()) {
        if (!r.isPrivate && r.status === 'lobby' && r.clientIds.size < 8) {
          targetRoom = r;
          break;
        }
      }
      if (targetRoom) {
        this.leaveCurrentRoom(client);
        client.roomCode = targetRoom.code;
        targetRoom.clientIds.add(client.id);
        this.emitLobbyState(targetRoom);
      } else {
        this.handleMessage(client, {
          type: 'create_room',
          name: client.name,
          skinId: client.skinId,
          arenaId: msg.arenaId || 'ocean',
          modeId: 'private_room',
          isPrivate: false,
        });
      }
      return;
    }

    if (type === 'leave_room') {
      this.leaveCurrentRoom(client);
      return;
    }

    if (type === 'start_match') {
      if (!client.roomCode) return;
      const room = this.rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id) return;
      this.startRoomMatch(room);
      return;
    }

    if (type === 'steer') {
      if (!client.roomCode) return;
      const room = this.rooms.get(client.roomCode);
      if (!room || room.status !== 'playing') return;
      const p = room.players.get(client.id);
      const angle = Number(msg.angle);
      if (p && p.alive && Number.isFinite(angle)) {
        p.targetAngle = angle;
      }
    }
  }

  private emitLobbyState(room: OnlineRoom): void {
    const members = Array.from(room.clientIds).map((id) => {
      const c = this.clients.get(id);
      return {
        id,
        name: c?.name ?? 'Player',
        isHost: id === room.hostId,
        skinId: c?.skinId ?? 'skin_0',
      };
    });
    this.broadcastRoom(room, {
      type: 'room_lobby',
      code: room.code,
      hostId: room.hostId,
      modeId: room.modeId,
      arenaId: room.arenaId,
      isPrivate: room.isPrivate,
      status: room.status,
      members,
    });
  }

  private leaveCurrentRoom(client: ConnectedClient): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;
    room.clientIds.delete(client.id);
    const p = room.players.get(client.id);
    if (p) {
      room.grid.clearOwner(p.slotIndex);
      room.players.delete(client.id);
    }
    if (room.clientIds.size === 0) {
      if (room.tickInterval) clearInterval(room.tickInterval);
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === client.id) {
      room.hostId = Array.from(room.clientIds)[0];
    }
    this.emitLobbyState(room);
  }

  private spawnHumanInRoom(room: OnlineRoom, client: ConnectedClient): SimPlayer {
    const theme = ARENA_THEMES[room.arenaId];
    const slot = room.nextSlot++;
    const pal = theme.palette[(slot - 1) % theme.palette.length];
    const existing = [
      ...Array.from(room.players.values()),
      ...room.aiBots,
    ].map((p) => ({ x: p.x, y: p.y }));
    const spawn = room.grid.findSafeSpawnCell(existing, 280);
    room.grid.stampInitialPatch(slot, spawn.gx, spawn.gy, 3);
    const player: SimPlayer = {
      id: client.id,
      slotIndex: slot,
      name: client.name,
      isHuman: true,
      isRemote: true,
      personality: 'competitive',
      x: (spawn.gx + 0.5) * CELL_SIZE,
      y: (spawn.gy + 0.5) * CELL_SIZE,
      angle: 0,
      targetAngle: 0,
      speed: 235,
      baseSpeed: 235,
      radius: 14,
      alive: true,
      respawnTimer: 0,
      livesLeft: 3,
      kills: 0,
      deaths: 0,
      territoryCells: room.grid.counts[slot],
      territoryPct: (room.grid.counts[slot] / TOTAL_PLAYABLE_CELLS) * 100,
      peakTerritoryPct: (room.grid.counts[slot] / TOTAL_PLAYABLE_CELLS) * 100,
      trail: [],
      isOutside: false,
      lastCellX: spawn.gx,
      lastCellY: spawn.gy,
      fillColor: pal.fill,
      borderColor: pal.border,
      trailColor: pal.trail,
      skinId: client.skinId,
      trailSkinId: 'trail_0',
      patternId: 'pat_0',
      markerId: 'mark_0',
      activePowerUp: null,
      powerUpTimer: 0,
      heldPowerUp: null,
      invulnerableTimer: 2.5,
      hitFlashTimer: 0,
      captureFlashTimer: 0,
      edgeBoostActive: false,
      aiStateTimer: 0,
      aiGoalAngle: 0,
      aiExcursionTarget: 20,
    };
    room.players.set(client.id, player);
    return player;
  }

  private startRoomMatch(room: OnlineRoom): void {
    if (room.tickInterval) clearInterval(room.tickInterval);
    room.grid.reset();
    room.players.clear();
    room.aiBots = [];
    room.nextSlot = 1;
    room.elapsedSec = 0;
    room.timeLeftSec = 120;
    room.status = 'playing';

    for (const cid of room.clientIds) {
      const client = this.clients.get(cid);
      if (client) this.spawnHumanInRoom(room, client);
    }

    // Fill remaining slots up to 5 contenders with authoritative server AI bots so small rooms stay lively
    const theme = ARENA_THEMES[room.arenaId];
    const desiredTotal = Math.max(4, room.players.size + 2);
    while (room.players.size + room.aiBots.length < desiredTotal) {
      const slot = room.nextSlot++;
      const pal = theme.palette[(slot - 1) % theme.palette.length];
      const spawn = room.grid.findSafeSpawnCell(
        [...Array.from(room.players.values()), ...room.aiBots].map((p) => ({ x: p.x, y: p.y })),
        260,
      );
      room.grid.stampInitialPatch(slot, spawn.gx, spawn.gy, 2);
      room.aiBots.push({
        id: `srv_bot_${slot}`,
        slotIndex: slot,
        name: `Bot ${slot}`,
        isHuman: false,
        isRemote: false,
        personality: 'strategic',
        x: (spawn.gx + 0.5) * CELL_SIZE,
        y: (spawn.gy + 0.5) * CELL_SIZE,
        angle: Math.random() * Math.PI * 2,
        targetAngle: 0,
        speed: 220,
        baseSpeed: 220,
        radius: 14,
        alive: true,
        respawnTimer: 0,
        livesLeft: 99,
        kills: 0,
        deaths: 0,
        territoryCells: room.grid.counts[slot],
        territoryPct: (room.grid.counts[slot] / TOTAL_PLAYABLE_CELLS) * 100,
        peakTerritoryPct: (room.grid.counts[slot] / TOTAL_PLAYABLE_CELLS) * 100,
        trail: [],
        isOutside: false,
        lastCellX: spawn.gx,
        lastCellY: spawn.gy,
        fillColor: pal.fill,
        borderColor: pal.border,
        trailColor: pal.trail,
        skinId: 'skin_1',
        trailSkinId: 'trail_1',
        patternId: 'pat_0',
        markerId: 'mark_0',
        activePowerUp: null,
        powerUpTimer: 0,
        heldPowerUp: null,
        invulnerableTimer: 2.0,
        hitFlashTimer: 0,
        captureFlashTimer: 0,
        edgeBoostActive: false,
        aiStateTimer: 0,
        aiGoalAngle: 0,
        aiExcursionTarget: 20,
      });
    }

    this.broadcastRoom(room, {
      type: 'match_started',
      code: room.code,
      arenaId: room.arenaId,
      modeId: room.modeId,
    });

    const dt = 0.05; // 20Hz authoritative server tick
    room.tickInterval = setInterval(() => this.tickRoom(room, dt), 50);
  }

  private tickRoom(room: OnlineRoom, dt: number): void {
    if (room.status !== 'playing') return;
    room.elapsedSec += dt;
    room.timeLeftSec = Math.max(0, room.timeLeftSec - dt);

    const allPlayers = [...Array.from(room.players.values()), ...room.aiBots];
    const activeSlots = allPlayers.filter((p) => p.alive).map((p) => p.slotIndex);

    for (const p of allPlayers) {
      if (!p.alive) {
        if (p.respawnTimer > 0) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0 && p.livesLeft > 0) {
            const spawn = room.grid.findSafeSpawnCell(
              allPlayers.filter((o) => o.alive).map((o) => ({ x: o.x, y: o.y })),
              250,
            );
            room.grid.stampInitialPatch(p.slotIndex, spawn.gx, spawn.gy, 2);
            p.x = (spawn.gx + 0.5) * CELL_SIZE;
            p.y = (spawn.gy + 0.5) * CELL_SIZE;
            p.trail = [];
            p.isOutside = false;
            p.alive = true;
            p.invulnerableTimer = 2.0;
          }
        }
        continue;
      }

      if (p.invulnerableTimer > 0) p.invulnerableTimer = Math.max(0, p.invulnerableTimer - dt);
      if (!p.isHuman) {
        p.targetAngle = computeAISteering(p, allPlayers, room.grid, [], dt, 1.0);
      }
      p.angle = rotateTowards(p.angle, p.targetAngle, 15.0 * dt);
      let nx = p.x + Math.cos(p.angle) * p.speed * dt;
      let ny = p.y + Math.sin(p.angle) * p.speed * dt;

      const clamped = clampToArena(nx, ny, p.radius + 4);
      if (clamped.hitRim) {
        nx = clamped.x;
        ny = clamped.y;
      }
      p.x = nx;
      p.y = ny;

      const owner = room.grid.getOwnerAtWorld(p.x, p.y);
      if (owner !== p.slotIndex) {
        if (!p.isOutside) {
          p.isOutside = true;
          p.trail = [{ x: p.x, y: p.y }];
        } else {
          const last = p.trail[p.trail.length - 1];
          if ((p.x - last.x) ** 2 + (p.y - last.y) ** 2 >= 12 * 12) {
            p.trail.push({ x: p.x, y: p.y });
          }
        }
      } else if (p.isOutside) {
        p.trail.push({ x: p.x, y: p.y });
        room.grid.captureTrail(p.slotIndex, p.trail, activeSlots);
        p.trail = [];
        p.isOutside = false;
      }
    }

    // Authoritative trail cut validation
    for (const attacker of allPlayers) {
      if (!attacker.alive) continue;
      for (const victim of allPlayers) {
        if (attacker.id === victim.id || !victim.alive || victim.invulnerableTimer > 0) continue;
        if (victim.isOutside && victim.trail.length >= 2) {
          const cutSq = (attacker.radius + 6) ** 2;
          for (let t = 0; t < victim.trail.length - 1; t++) {
            const a = victim.trail[t];
            const b = victim.trail[t + 1];
            if (pointToSegmentDistSq(attacker.x, attacker.y, a.x, a.y, b.x, b.y) <= cutSq) {
              this.eliminateInRoom(room, victim, attacker);
              break;
            }
          }
        }
      }
    }

    for (const p of allPlayers) {
      p.territoryCells = room.grid.counts[p.slotIndex] ?? 0;
      p.territoryPct = Number(((p.territoryCells / TOTAL_PLAYABLE_CELLS) * 100).toFixed(1));
      if (p.territoryPct > p.peakTerritoryPct) p.peakTerritoryPct = p.territoryPct;
    }

    const rleGrid = encodeRLE(room.grid.cells);
    const snapshot = {
      type: 'room_state',
      timeLeftSec: Math.ceil(room.timeLeftSec),
      rleGrid,
      players: allPlayers.map((p) => ({
        id: p.id,
        slotIndex: p.slotIndex,
        name: p.name,
        isHuman: p.isHuman,
        x: Math.round(p.x),
        y: Math.round(p.y),
        angle: Number(p.angle.toFixed(2)),
        alive: p.alive,
        livesLeft: p.livesLeft,
        kills: p.kills,
        territoryPct: p.territoryPct,
        fillColor: p.fillColor,
        borderColor: p.borderColor,
        trailColor: p.trailColor,
        trail: p.trail.map((pt) => ({ x: Math.round(pt.x), y: Math.round(pt.y) })),
      })),
    };
    this.broadcastRoom(room, snapshot);

    if (room.timeLeftSec <= 0) {
      room.status = 'finished';
      if (room.tickInterval) clearInterval(room.tickInterval);
      room.tickInterval = null;
      const ranked = [...allPlayers].sort((a, b) => b.territoryPct - a.territoryPct);
      this.broadcastRoom(room, {
        type: 'match_finished',
        winnerId: ranked[0]?.id ?? null,
        winnerName: ranked[0]?.name ?? 'Nobody',
        standings: ranked.map((p, i) => ({
          rank: i + 1,
          id: p.id,
          name: p.name,
          territoryPct: p.territoryPct,
          kills: p.kills,
        })),
      });
    }
  }

  private eliminateInRoom(room: OnlineRoom, victim: SimPlayer, killer: SimPlayer | null): void {
    victim.alive = false;
    victim.deaths++;
    victim.livesLeft = Math.max(0, victim.livesLeft - 1);
    victim.trail = [];
    victim.isOutside = false;
    room.grid.clearOwner(victim.slotIndex);
    if (killer && killer.id !== victim.id) killer.kills++;
    if (victim.livesLeft > 0) {
      victim.respawnTimer = 2.0;
    }
  }
}
