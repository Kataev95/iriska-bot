"""Stable public API, composed from domain repositories instead of inheritance.

Existing handlers can keep calling db.method(...). New code can use a named
repository, e.g. db.users.get_user(...). Every repository shares one connection
and one transaction lock. The aliases below are explicit and signature-preserving.
"""
from __future__ import annotations

import aiosqlite

from storage.base import repository_method
from storage.connection import DatabaseConnection
from storage.schema import SCHEMA
from storage.users import UsersRepository
from storage.statistics import StatisticsRepository
from storage.orders import OrdersRepository
from storage.bonuses import BonusesRepository
from storage.quizzes import QuizzesRepository
from storage.duels import DuelsRepository
from storage.pets import PetsRepository
from storage.streaks import StreaksRepository
from storage.pet_media import PetMediaRepository
from storage.events import EventsRepository
from storage.game import GameRepository
from storage.adventures import AdventuresRepository
from storage.home import HomeRepository
from storage.inventory import InventoryRepository
from storage.migrations import MigrationsRepository
from storage.arcade import ArcadeRepository
from storage.countryside import CountrysideRepository
from storage.market import MarketRepository
from storage.league import LeagueRepository
from storage.seasons import SeasonsRepository
from storage.studio import StudioRepository
from storage.progression import ProgressionRepository
from storage.tycoon import TycoonRepository
from storage.businesses import BusinessesRepository


class Database:
    PET_FIELDS = PetMediaRepository.PET_FIELDS

    def __init__(self, path: str) -> None:
        self.connection = DatabaseConnection(path)
        self.users = UsersRepository(self)
        self.statistics = StatisticsRepository(self)
        self.orders = OrdersRepository(self)
        self.bonuses = BonusesRepository(self)
        self.quizzes = QuizzesRepository(self)
        self.duels = DuelsRepository(self)
        self.pets = PetsRepository(self)
        self.streaks = StreaksRepository(self)
        self.pet_media = PetMediaRepository(self)
        self.events = EventsRepository(self)
        self.game = GameRepository(self)
        self.adventures = AdventuresRepository(self)
        self.home = HomeRepository(self)
        self.inventory = InventoryRepository(self)
        self.migrations = MigrationsRepository(self)
        self.arcade = ArcadeRepository(self)
        self.countryside = CountrysideRepository(self)
        self.market = MarketRepository(self)
        self.league = LeagueRepository(self)
        self.seasons = SeasonsRepository(self)
        self.studio = StudioRepository(self)
        self.progression = ProgressionRepository(self)
        self.tycoon = TycoonRepository(self)
        self.businesses = BusinessesRepository(self)

    @property
    def path(self):
        return self.connection.path

    @path.setter
    def path(self, value):
        self.connection.path = value

    @property
    def _lock(self):
        return self.connection._lock

    @_lock.setter
    def _lock(self, value):
        self.connection._lock = value

    @property
    def _db(self):
        return self.connection._db

    @_db.setter
    def _db(self, value):
        self.connection._db = value

    async def connect(self) -> None:
        await self.connection.connect()
        await self._migrate()
        await self._migrate_pet_game()
        await self._require().commit()

    async def close(self) -> None:
        await self.connection.close()

    def _require(self) -> aiosqlite.Connection:
        return self.connection._require()

    ensure_user = repository_method("users", UsersRepository.ensure_user)
    get_user = repository_method("users", UsersRepository.get_user)
    find_by_username = repository_method("users", UsersRepository.find_by_username)
    known_chats = repository_method("users", UsersRepository.known_chats)
    chat_totals = repository_method("users", UsersRepository.chat_totals)
    adjust_balance = repository_method("users", UsersRepository.adjust_balance)
    user_names = repository_method("users", UsersRepository.user_names)
    try_count_message = repository_method("statistics", StatisticsRepository.try_count_message)
    rank = repository_method("statistics", StatisticsRepository.rank)
    top_alltime = repository_method("statistics", StatisticsRepository.top_alltime)
    top_since = repository_method("statistics", StatisticsRepository.top_since)
    user_count_since = repository_method("statistics", StatisticsRepository.user_count_since)
    user_count_on = repository_method("statistics", StatisticsRepository.user_count_on)
    ensure_stats_period = repository_method("statistics", StatisticsRepository.ensure_stats_period)
    close_stats_period = repository_method("statistics", StatisticsRepository.close_stats_period)
    create_order = repository_method("orders", OrdersRepository.create_order)
    list_orders = repository_method("orders", OrdersRepository.list_orders)
    complete_order = repository_method("orders", OrdersRepository.complete_order)
    refund_order = repository_method("orders", OrdersRepository.refund_order)
    claim_bonus = repository_method("bonuses", BonusesRepository.claim_bonus)
    bonus_block_until = repository_method("bonuses", BonusesRepository.bonus_block_until)
    active_bonus_watches = repository_method("bonuses", BonusesRepository.active_bonus_watches)
    finish_expired_bonus_watch = repository_method("bonuses", BonusesRepository.finish_expired_bonus_watch)
    revoke_bonus = repository_method("bonuses", BonusesRepository.revoke_bonus)
    create_quiz = repository_method("quizzes", QuizzesRepository.create_quiz)
    active_quiz = repository_method("quizzes", QuizzesRepository.active_quiz)
    active_quiz_chat_ids = repository_method("quizzes", QuizzesRepository.active_quiz_chat_ids)
    try_win_quiz = repository_method("quizzes", QuizzesRepository.try_win_quiz)
    cancel_quiz = repository_method("quizzes", QuizzesRepository.cancel_quiz)
    cancel_active_quizzes = repository_method("quizzes", QuizzesRepository.cancel_active_quizzes)
    enqueue_quizzes = repository_method("quizzes", QuizzesRepository.enqueue_quizzes)
    activate_next_quiz = repository_method("quizzes", QuizzesRepository.activate_next_quiz)
    queued_count = repository_method("quizzes", QuizzesRepository.queued_count)
    chats_with_queued = repository_method("quizzes", QuizzesRepository.chats_with_queued)
    expire_old_duels = repository_method("duels", DuelsRepository.expire_old_duels)
    has_pending_duel = repository_method("duels", DuelsRepository.has_pending_duel)
    create_duel = repository_method("duels", DuelsRepository.create_duel)
    pending_duel_for_target = repository_method("duels", DuelsRepository.pending_duel_for_target)
    pending_duel_by_challenger = repository_method("duels", DuelsRepository.pending_duel_by_challenger)
    set_duel_status = repository_method("duels", DuelsRepository.set_duel_status)
    settle_duel = repository_method("duels", DuelsRepository.settle_duel)
    _pair = staticmethod(PetsRepository._pair)
    get_pet = repository_method("pets", PetsRepository.get_pet)
    pet_for_pair = repository_method("pets", PetsRepository.pet_for_pair)
    user_pets = repository_method("pets", PetsRepository.user_pets)
    _active_pet_count = repository_method("pets", PetsRepository._active_pet_count)
    expire_pet_invites = repository_method("pets", PetsRepository.expire_pet_invites)
    create_pet_invite = repository_method("pets", PetsRepository.create_pet_invite)
    answer_pet_invite = repository_method("pets", PetsRepository.answer_pet_invite)
    rename_pet = repository_method("pets", PetsRepository.rename_pet)
    abandon_pet = repository_method("pets", PetsRepository.abandon_pet)
    top_pets = repository_method("pets", PetsRepository.top_pets)
    shield_pet_streaks_after_outage = repository_method("streaks", StreaksRepository.shield_pet_streaks_after_outage)
    record_pet_message = repository_method("streaks", StreaksRepository.record_pet_message)
    sweep_lost_pets = repository_method("streaks", StreaksRepository.sweep_lost_pets)
    restore_pet = repository_method("streaks", StreaksRepository.restore_pet)
    use_pet_freezes = repository_method("streaks", StreaksRepository.use_pet_freezes)
    pets_to_remind = repository_method("streaks", StreaksRepository.pets_to_remind)
    update_pet = repository_method("pet_media", PetMediaRepository.update_pet)
    get_pet_media = repository_method("pet_media", PetMediaRepository.get_pet_media)
    set_pet_media = repository_method("pet_media", PetMediaRepository.set_pet_media)
    drop_pet_media = repository_method("pet_media", PetMediaRepository.drop_pet_media)
    get_pet_action = repository_method("pet_media", PetMediaRepository.get_pet_action)
    set_pet_action = repository_method("pet_media", PetMediaRepository.set_pet_action)
    pets_for_events = repository_method("events", EventsRepository.pets_for_events)
    create_pet_event = repository_method("events", EventsRepository.create_pet_event)
    set_pet_event_message = repository_method("events", EventsRepository.set_pet_event_message)
    get_pet_event = repository_method("events", EventsRepository.get_pet_event)
    press_pet_event = repository_method("events", EventsRepository.press_pet_event)
    resolve_pet_event = repository_method("events", EventsRepository.resolve_pet_event)
    fail_pet_event_delivery = repository_method("events", EventsRepository.fail_pet_event_delivery)
    expire_pet_events = repository_method("events", EventsRepository.expire_pet_events)
    _game_pet = repository_method("game", GameRepository._game_pet)
    _game_refresh = repository_method("game", GameRepository._game_refresh)
    game_refresh = repository_method("game", GameRepository.game_refresh)
    game_care = repository_method("game", GameRepository.game_care)
    game_buy = repository_method("game", GameRepository.game_buy)
    game_wear = repository_method("game", GameRepository.game_wear)
    start_trip = repository_method("adventures", AdventuresRepository.start_trip)
    active_trip = repository_method("adventures", AdventuresRepository.active_trip)
    claim_trip = repository_method("adventures", AdventuresRepository.claim_trip)
    _daily_state = repository_method("adventures", AdventuresRepository._daily_state)
    daily_state = repository_method("adventures", AdventuresRepository.daily_state)
    claim_daily = repository_method("adventures", AdventuresRepository.claim_daily)
    home_state = repository_method("home", HomeRepository.home_state)
    build_room = repository_method("home", HomeRepository.build_room)
    use_room = repository_method("home", HomeRepository.use_room)
    inventory_state = repository_method("inventory", InventoryRepository.inventory_state)
    craft_trophy = repository_method("inventory", InventoryRepository.craft_trophy)
    _migrate = repository_method("migrations", MigrationsRepository._migrate)
    _migrate_arcade = repository_method("arcade", ArcadeRepository._migrate_arcade)
    _arcade_state = repository_method("arcade", ArcadeRepository._arcade_state)
    arcade_state = repository_method("arcade", ArcadeRepository.arcade_state)
    arcade_action = repository_method("arcade", ArcadeRepository.arcade_action)
    _migrate_countryside = repository_method("countryside", CountrysideRepository._migrate_countryside)
    _country_levels = repository_method("countryside", CountrysideRepository._country_levels)
    _country_goods_add = repository_method("countryside", CountrysideRepository._country_goods_add)
    _country_counts = repository_method("countryside", CountrysideRepository._country_counts)
    countryside_state = repository_method("countryside", CountrysideRepository.countryside_state)
    _countryside_state = repository_method("countryside", CountrysideRepository._countryside_state)
    country_upgrade = repository_method("countryside", CountrysideRepository.country_upgrade)
    farm_action = repository_method("countryside", CountrysideRepository.farm_action)
    fish_cast = repository_method("countryside", CountrysideRepository.fish_cast)
    fish_reel = repository_method("countryside", CountrysideRepository.fish_reel)
    country_sell = repository_method("countryside", CountrysideRepository.country_sell)
    _migrate_market = repository_method("market", MarketRepository._migrate_market)
    _market_adjust_stock = repository_method("market", MarketRepository._market_adjust_stock)
    _market_debit_stock = repository_method("market", MarketRepository._market_debit_stock)
    _expire_market_locked = repository_method("market", MarketRepository._expire_market_locked)
    market_state = repository_method("market", MarketRepository.market_state)
    create_market_listing = repository_method("market", MarketRepository.create_market_listing)
    cancel_market_listing = repository_method("market", MarketRepository.cancel_market_listing)
    buy_market_listing = repository_method("market", MarketRepository.buy_market_listing)
    _league_scores = repository_method("league", LeagueRepository._league_scores)
    _badge_metrics = repository_method("league", LeagueRepository._badge_metrics)
    league_state = repository_method("league", LeagueRepository.league_state)
    _migrate_seasons = repository_method("seasons", SeasonsRepository._migrate_seasons)
    _season_metrics = repository_method("seasons", SeasonsRepository._season_metrics)
    _season_titles = repository_method("seasons", SeasonsRepository._season_titles)
    season_equipped_title = repository_method("seasons", SeasonsRepository.season_equipped_title)
    season_state = repository_method("seasons", SeasonsRepository.season_state)
    claim_season_challenge = repository_method("seasons", SeasonsRepository.claim_season_challenge)
    equip_season_title = repository_method("seasons", SeasonsRepository.equip_season_title)
    _migrate_studio = repository_method("studio", StudioRepository._migrate_studio)
    _chapter_row = repository_method("studio", StudioRepository._chapter_row)
    chapter_state = repository_method("studio", StudioRepository.chapter_state)
    advance_chapter = repository_method("studio", StudioRepository.advance_chapter)
    _record_chapter_activity = repository_method("studio", StudioRepository._record_chapter_activity)
    chapter_stats = repository_method("studio", StudioRepository.chapter_stats)
    reserve_chapter_announcement = repository_method("studio", StudioRepository.reserve_chapter_announcement)
    release_chapter_announcement = repository_method("studio", StudioRepository.release_chapter_announcement)
    studio_equipped = repository_method("studio", StudioRepository.studio_equipped)
    _studio_metrics = repository_method("studio", StudioRepository._studio_metrics)
    _studio_album = repository_method("studio", StudioRepository._studio_album)
    studio_state = repository_method("studio", StudioRepository.studio_state)
    equip_studio_style = repository_method("studio", StudioRepository.equip_studio_style)
    _migrate_progression = repository_method("progression", ProgressionRepository._migrate_progression)
    _progression_choices = repository_method("progression", ProgressionRepository._progression_choices)
    _progression_effects = repository_method("progression", ProgressionRepository._progression_effects)
    progression_state = repository_method("progression", ProgressionRepository.progression_state)
    _progression_state = repository_method("progression", ProgressionRepository._progression_state)
    learn_skill = repository_method("progression", ProgressionRepository.learn_skill)
    choose_specialization = repository_method("progression", ProgressionRepository.choose_specialization)
    claim_level_milestone = repository_method("progression", ProgressionRepository.claim_level_milestone)
    _tycoon_job = repository_method("tycoon", TycoonRepository._tycoon_job)
    hire_tycoon_worker = repository_method("tycoon", TycoonRepository.hire_tycoon_worker)
    tap_tycoon_job = repository_method("tycoon", TycoonRepository.tap_tycoon_job)
    _migrate_business = repository_method("businesses", BusinessesRepository._migrate_business)
    business_state = repository_method("businesses", BusinessesRepository.business_state)
    _business_deduct = repository_method("businesses", BusinessesRepository._business_deduct)
    build_business = repository_method("businesses", BusinessesRepository.build_business)
    start_business_job = repository_method("businesses", BusinessesRepository.start_business_job)
    collect_business_job = repository_method("businesses", BusinessesRepository.collect_business_job)
    sell_business_goods = repository_method("businesses", BusinessesRepository.sell_business_goods)
    _migrate_pet_game = repository_method("migrations", MigrationsRepository._migrate_pet_game)
    choose_profession = repository_method("progression", ProgressionRepository.choose_profession)
    _game_read = repository_method("connection", DatabaseConnection._game_read)
    _game_transaction = repository_method("connection", DatabaseConnection._game_transaction)
