//! Outbound broker market-data feed.
//!
//! `WebSocketManager` owns the broker socket and publishes normalised
//! `FeedEvent`s; the client-facing feed server (`crate::openalgo_backend::feed`) subscribes
//! with `subscribe_ticks()` and maps them to the web's `market_data` frames.
//! Broker specifics live in each adapter's `BrokerFeed`.

pub mod handshake;
mod manager;

pub use crate::openalgo_backend::brokers::common::streaming::{
    BrokerFeed, FeedEvent, FeedMode, FeedSubscription, MarketEvent, NormalizedDepth,
    NormalizedTick, OrderUpdate, StopKind,
};
pub use manager::{
    Connection, DropCause, FeedConfig, FeedFactory, FeedStats, FeedStatus, LastDrop, MarketPacket,
    Packet, PacketKind, PoolLimits, Reader, SessionId, SinceConnect, WebSocketManager,
    TICK_CHANNEL_CAP,
};
