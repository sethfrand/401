import random
import unittest

import subway_runner


class StubRandom:
    def __init__(self, *, randrange_values=None, random_values=None, choice_value=None):
        self.randrange_values = list(randrange_values or [])
        self.random_values = list(random_values or [])
        self.choice_value = choice_value or subway_runner.KIND_BLOCK

    def randrange(self, upper):
        if self.randrange_values:
            value = self.randrange_values.pop(0)
            if 0 <= value < upper:
                return value
        return 0

    def random(self):
        if self.random_values:
            return self.random_values.pop(0)
        return 1.0

    def shuffle(self, values):
        return None

    def choice(self, values):
        if self.choice_value in values:
            return self.choice_value
        return values[0]


class HandleKeyTests(unittest.TestCase):
    def test_start_and_quit_keys_work_before_game_start(self):
        state = subway_runner.new_game()

        self.assertEqual(subway_runner.handle_key(10, state, started=False), "start")
        self.assertEqual(subway_runner.handle_key(ord("q"), state, started=False), "quit")
        self.assertTrue(state.quit_requested)

    def test_lane_changes_are_clamped(self):
        state = subway_runner.new_game()
        state.lane = 0

        self.assertEqual(subway_runner.handle_key(ord("a"), state, started=True), "move")
        self.assertEqual(state.lane, 0)

        state.lane = subway_runner.LANE_COUNT - 1
        self.assertEqual(subway_runner.handle_key(ord("d"), state, started=True), "move")
        self.assertEqual(state.lane, subway_runner.LANE_COUNT - 1)

    def test_jump_slide_and_restart_update_state(self):
        state = subway_runner.new_game()

        self.assertEqual(subway_runner.handle_key(ord("w"), state, started=True), "jump")
        self.assertEqual(state.action, "jump")
        self.assertEqual(state.action_ticks, subway_runner.JUMP_TICKS)

        self.assertEqual(subway_runner.handle_key(ord("s"), state, started=True), "slide")
        self.assertEqual(state.action, "slide")
        self.assertEqual(state.action_ticks, subway_runner.SLIDE_TICKS)

        state.ended = True
        self.assertEqual(subway_runner.handle_key(ord("r"), state, started=True), "restart")


class UpdateStateTests(unittest.TestCase):
    def test_collecting_coin_updates_score_and_status(self):
        state = subway_runner.new_game()
        player_row = 5
        state.entities = [subway_runner.Entity(lane=state.lane, row=player_row - 1, kind=subway_runner.KIND_COIN)]
        state.spawn_cooldown = 1

        subway_runner.update_state(state, player_row + 1, random.Random(0))

        self.assertEqual(state.coins, 1)
        self.assertEqual(
            state.score,
            5 + subway_runner.COIN_SCORE,
        )
        self.assertEqual(state.recent_status, "COIN")
        self.assertFalse(state.ended)
        self.assertEqual(state.entities, [])

    def test_jump_and_slide_avoid_matching_obstacles(self):
        jump_state = subway_runner.new_game()
        jump_state.action = "jump"
        jump_state.action_ticks = 2
        jump_state.entities = [subway_runner.Entity(lane=jump_state.lane, row=4, kind=subway_runner.KIND_LOW)]
        jump_state.spawn_cooldown = 1

        subway_runner.update_state(jump_state, 6, random.Random(0))

        self.assertFalse(jump_state.ended)
        self.assertEqual(jump_state.entities, [])

        slide_state = subway_runner.new_game()
        slide_state.action = "slide"
        slide_state.action_ticks = 2
        slide_state.entities = [subway_runner.Entity(lane=slide_state.lane, row=4, kind=subway_runner.KIND_HIGH)]
        slide_state.spawn_cooldown = 1

        subway_runner.update_state(slide_state, 6, random.Random(0))

        self.assertFalse(slide_state.ended)
        self.assertEqual(slide_state.entities, [])

    def test_blocking_collision_ends_run(self):
        state = subway_runner.new_game()
        state.entities = [subway_runner.Entity(lane=state.lane, row=3, kind=subway_runner.KIND_BLOCK)]
        state.spawn_cooldown = 1

        subway_runner.update_state(state, 5, random.Random(0))

        self.assertTrue(state.ended)
        self.assertEqual(state.collision_reason, "Crashed into a train")

    def test_action_and_status_expire_back_to_running_state(self):
        state = subway_runner.new_game()
        subway_runner.set_action(state, "jump", 1)
        state.spawn_cooldown = 1

        subway_runner.update_state(state, 8, random.Random(0))

        self.assertEqual(state.action, "run")
        self.assertEqual(state.action_ticks, 0)
        self.assertEqual(state.recent_status, "")
        self.assertEqual(state.status_ticks, 0)


class SpawnRowTests(unittest.TestCase):
    def test_high_speed_spawn_preserves_one_safe_lane(self):
        state = subway_runner.new_game()
        state.tick_seconds = subway_runner.START_TICK_SECONDS / 1.5
        rng = StubRandom(
            randrange_values=[1],
            random_values=[0.0],
            choice_value=subway_runner.KIND_BLOCK,
        )

        subway_runner.spawn_row(state, rng)

        self.assertEqual(len(state.entities), 2)
        self.assertEqual({entity.lane for entity in state.entities}, {0, 2})
        self.assertTrue(all(entity.kind == subway_runner.KIND_BLOCK for entity in state.entities))
        self.assertEqual(state.spawn_cooldown, 1)

    def test_coin_spawn_creates_single_collectible(self):
        state = subway_runner.new_game()
        rng = StubRandom(
            randrange_values=[0, 2],
            random_values=[0.99, 0.0],
        )

        subway_runner.spawn_row(state, rng)

        self.assertEqual(len(state.entities), 1)
        self.assertEqual(state.entities[0].kind, subway_runner.KIND_COIN)
        self.assertEqual(state.entities[0].lane, 2)


if __name__ == "__main__":
    unittest.main()
