/**
 * @typedef {{
 * id: string,
 * username: string,
 * fullName: string,
 * bio: string,
 * avatar: string
 * }} User
 *
 * @typedef {{
 * id: string,
 * authorId: string,
 * content: string,
 * createdAt: string,
 * likes: string[],
 * comments: { id: string, authorId: string, content: string, createdAt: string }[]
 * }} Post
 *
 * @typedef {{
 * id: string,
 * participants: string[],
 * messages: { id: string, senderId: string, text: string, createdAt: string }[]
 * }} Thread
 */

export const TYPE_HINTS = {
  user: "User",
  post: "Post",
  thread: "Thread"
};
