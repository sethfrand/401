import unittest

import flappy_terminal as game


class FlappyTerminalTests(unittest.TestCase):
    def test_init_game_state_defaults(self):
        width, height = 80, 24
        state = game.init_game_state(width, height)

        self.assertEqual(state["bird_x"], max(8, width // 4))
        self.assertEqual(state["bird_y"], height / 2.0)
        self.assertEqual(state["bird_vy"], 0.0)
        self.assertEqual(state["pipes"], [])
        self.assertEqual(state["spawn_timer"], 0.0)
        self.assertEqual(state["score"], 0)
        self.assertFalse(state["game_over"])

    def test_spawn_pipe_gap_bounds(self):
        width, height = 60, 20
        for _ in range(100):
            pipe = game.spawn_pipe(width, height)
            self.assertEqual(pipe["x"], float(width))
            self.assertEqual(pipe["gap_bottom"] - pipe["gap_top"] + 1, game.PIPE_GAP_SIZE)
            self.assertGreaterEqual(pipe["gap_top"], 0)
            self.assertLess(pipe["gap_bottom"], height)
            self.assertFalse(pipe["scored"])

    def test_collision_inside_pipe_outside_gap(self):
        pipe = {
            "x": 10.0,
            "gap_top": 5,
            "gap_bottom": 9,
            "scored": False,
        }
        self.assertTrue(game.collides(10, 4, pipe))
        self.assertTrue(game.collides(12, 10, pipe))
        self.assertFalse(game.collides(10, 6, pipe))
        self.assertFalse(game.collides(13, 4, pipe))

    def test_game_constants_are_reasonable(self):
        self.assertGreater(game.FPS, 0)
        self.assertGreater(game.PIPE_WIDTH, 0)
        self.assertGreater(game.PIPE_GAP_SIZE, 0)
        self.assertGreater(game.PIPE_SPAWN_INTERVAL, 0)


if __name__ == "__main__":
    unittest.main()
