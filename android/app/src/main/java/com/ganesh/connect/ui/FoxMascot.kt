package com.ganesh.connect.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ganesh.connect.R

val PastelCream = Color(0xFFFFFCF6)
val FoxInk = Color(0xFF2F2836)
val FoxOrange = Color(0xFFF08A48)
val FoxOrangeLight = Color(0xFFF8AC6E)
val FoxOrangeDark = Color(0xFFD96B30)
val FoxBrown = Color(0xFF6B4235)
val FoxCream = Color(0xFFFFF4E1)

@Composable
fun FoxSpeechBubble(
    text: String,
    onClick: (() -> Unit)? = null
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = if (onClick != null) {
            Modifier.clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick
            )
        } else {
            Modifier
        }
    ) {
        Box(
            modifier = Modifier
                .shadow(
                    elevation = 10.dp,
                    shape = RoundedCornerShape(24.dp),
                    ambientColor = Color(0x337A5EC9),
                    spotColor = Color(0x287A5EC9)
                )
                .background(PastelCream, RoundedCornerShape(24.dp))
                .padding(horizontal = 24.dp, vertical = 14.dp)
        ) {
            Text(
                text = text,
                color = FoxInk,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )
        }
        // Cute bubble pointer tail
        Canvas(
            modifier = Modifier
                .size(width = 24.dp, height = 11.dp)
                .offset(y = (-1).dp)
        ) {
            val path = Path().apply {
                moveTo(0f, 0f)
                lineTo(size.width, 0f)
                lineTo(size.width * 0.42f, size.height)
                close()
            }
            drawPath(path, PastelCream)
        }
    }
}

@Composable
fun FoxMascot(
    connected: Boolean,
    isConnecting: Boolean,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null
) {
    val transition = rememberInfiniteTransition(label = "fox")
    val bob by transition.animateFloat(
        initialValue = -2.5f,
        targetValue = 2.5f,
        animationSpec = infiniteRepeatable(
            animation = tween(1800, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse
        ),
        label = "bob"
    )
    val tailWag by transition.animateFloat(
        initialValue = if (connected) -5f else -2f,
        targetValue = if (connected) 6f else 2f,
        animationSpec = infiniteRepeatable(
            animation = tween(if (connected) 900 else 2000, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse
        ),
        label = "tailWag"
    )

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(width = 260.dp, height = 215.dp)
            .then(
                if (onClick != null) {
                    Modifier.clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onClick
                    )
                } else {
                    Modifier
                }
            )
    ) {
        AnimatedContent(
            targetState = connected,
            transitionSpec = {
                (fadeIn(tween(380, easing = FastOutSlowInEasing)) +
                    scaleIn(
                        initialScale = 0.86f,
                        animationSpec = spring(
                            dampingRatio = Spring.DampingRatioMediumBouncy,
                            stiffness = Spring.StiffnessLow
                        )
                    )) togetherWith
                    (fadeOut(tween(260)) + scaleOut(targetScale = 0.90f, animationSpec = tween(260)))
            },
            label = "fox_state"
        ) { isConnected ->
            if (!isConnected) {
                IconFoxWaiting(isConnecting = isConnecting, bob = bob)
            } else {
                HappyConnectedFox(bob = bob, tailWag = tailWag)
            }
        }
    }
}

/**
 * Displays the user's icon fox artwork with its original cool expression
 * gently animated (float, head tilt, breathing, and pulse when connecting)
 * until the phone connects to the Mac.
 */
@Composable
private fun IconFoxWaiting(
    isConnecting: Boolean,
    bob: Float
) {
    val transition = rememberInfiniteTransition(label = "icon_fox")
    val sway by transition.animateFloat(
        initialValue = -2.4f,
        targetValue = 2.4f,
        animationSpec = infiniteRepeatable(
            animation = tween(if (isConnecting) 1200 else 2600, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse
        ),
        label = "sway"
    )
    val breathe by transition.animateFloat(
        initialValue = 0.975f,
        targetValue = 1.03f,
        animationSpec = infiniteRepeatable(
            animation = tween(if (isConnecting) 950 else 2100, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse
        ),
        label = "breathe"
    )
    val pulse by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1300, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "pulse"
    )

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier.size(width = 260.dp, height = 215.dp)
    ) {
        // Dreamy pastel clouds, connecting radar ring, and grounded shadow
        Canvas(modifier = Modifier.size(width = 260.dp, height = 215.dp)) {
            val w = size.width
            val h = size.height
            val cx = w / 2f
            val cy = h * 0.45f
            val baseY = h * 0.91f
            val scale = w / 260f

            // Soft clouds matching the pastel backdrop
            drawOval(
                color = Color.White.copy(alpha = 0.25f),
                topLeft = Offset(cx - 108f * scale, h * 0.24f),
                size = Size(92f * scale, 52f * scale)
            )
            drawOval(
                color = Color.White.copy(alpha = 0.22f),
                topLeft = Offset(cx - 58f * scale, h * 0.14f),
                size = Size(118f * scale, 70f * scale)
            )
            drawOval(
                color = Color.White.copy(alpha = 0.20f),
                topLeft = Offset(cx + 22f * scale, h * 0.30f),
                size = Size(94f * scale, 50f * scale)
            )

            // Expanding warm-orange radar ring while linking to Mac
            if (isConnecting) {
                val ringRadius = (74f + pulse * 36f) * scale
                drawCircle(
                    color = FoxOrange.copy(alpha = (1f - pulse) * 0.55f),
                    radius = ringRadius,
                    center = Offset(cx, cy),
                    style = Stroke(width = 4f * scale)
                )
            } else {
                // Soft ambient halo ring behind the icon fox
                drawCircle(
                    color = Color.White.copy(alpha = 0.22f + (breathe - 0.975f) * 2.2f),
                    radius = 88f * scale * breathe,
                    center = Offset(cx, cy)
                )
            }

            // Ground shadow oval reacts subtly to the fox floating up/down
            val shadowScale = 1f - (bob * 0.015f)
            val shadowW = 136f * scale * shadowScale
            drawOval(
                color = Color(0xFFB79CE6).copy(alpha = 0.52f),
                topLeft = Offset(cx - shadowW / 2f, baseY - 12f * scale),
                size = Size(shadowW, 21f * scale)
            )
        }

        // Animated circular icon fox image preserving its original expression
        Image(
            painter = painterResource(id = R.drawable.splash_fox_badge),
            contentDescription = "DroidLink fox",
            modifier = Modifier
                .offset(y = (-9).dp)
                .size(164.dp)
                .graphicsLayer {
                    translationY = bob * 1.9f * density
                    rotationZ = sway
                    scaleX = breathe
                    scaleY = breathe
                }
        )
    }
}

@Composable
private fun HappyConnectedFox(
    bob: Float,
    tailWag: Float
) {
    val connected = true
    val isConnecting = false
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier.size(width = 260.dp, height = 215.dp)
    ) {
        Canvas(modifier = Modifier.size(width = 260.dp, height = 215.dp)) {
            val w = size.width
            val h = size.height
            val cx = w / 2f
            val baseY = h * 0.90f
            val scale = w / 260f

            // Soft dreamy clouds behind the fox
            drawOval(
                color = Color.White.copy(alpha = 0.25f),
                topLeft = Offset(cx - 108f * scale, h * 0.24f),
                size = Size(92f * scale, 52f * scale)
            )
            drawOval(
                color = Color.White.copy(alpha = 0.22f),
                topLeft = Offset(cx - 58f * scale, h * 0.14f),
                size = Size(118f * scale, 70f * scale)
            )
            drawOval(
                color = Color.White.copy(alpha = 0.20f),
                topLeft = Offset(cx + 22f * scale, h * 0.30f),
                size = Size(94f * scale, 50f * scale)
            )

            // Ground shadow oval (matches reference lavender shadow)
            drawOval(
                color = Color(0xFFB79CE6).copy(alpha = 0.58f),
                topLeft = Offset(cx - 72f * scale, baseY - 12f * scale),
                size = Size(144f * scale, 22f * scale)
            )

            val yOff = bob * scale

            // Fluffy tail with cream tip (gently wags!)
            rotate(degrees = tailWag, pivot = Offset(cx + 24f * scale, baseY - 30f * scale + yOff)) {
                val tailPath = Path().apply {
                    moveTo(cx + 18f * scale, baseY - 16f * scale + yOff)
                    cubicTo(
                        cx + 68f * scale, baseY - 10f * scale + yOff,
                        cx + 96f * scale, baseY - 56f * scale + yOff,
                        cx + 76f * scale, baseY - 90f * scale + yOff
                    )
                    cubicTo(
                        cx + 50f * scale, baseY - 78f * scale + yOff,
                        cx + 30f * scale, baseY - 52f * scale + yOff,
                        cx + 18f * scale, baseY - 16f * scale + yOff
                    )
                    close()
                }
                drawPath(
                    tailPath,
                    brush = Brush.verticalGradient(
                        listOf(FoxOrangeLight, FoxOrange, FoxOrangeDark),
                        startY = baseY - 90f * scale + yOff,
                        endY = baseY - 10f * scale + yOff
                    )
                )
                // Cream wavy tip
                val tipPath = Path().apply {
                    moveTo(cx + 76f * scale, baseY - 90f * scale + yOff)
                    cubicTo(
                        cx + 87f * scale, baseY - 74f * scale + yOff,
                        cx + 84f * scale, baseY - 58f * scale + yOff,
                        cx + 71f * scale, baseY - 52f * scale + yOff
                    )
                    lineTo(cx + 63f * scale, baseY - 59f * scale + yOff)
                    lineTo(cx + 56f * scale, baseY - 55f * scale + yOff)
                    cubicTo(
                        cx + 50f * scale, baseY - 68f * scale + yOff,
                        cx + 58f * scale, baseY - 82f * scale + yOff,
                        cx + 76f * scale, baseY - 90f * scale + yOff
                    )
                    close()
                }
                drawPath(tipPath, FoxCream)
            }

            // Cute rounded body
            val bodyPath = Path().apply {
                moveTo(cx - 32f * scale, baseY - 58f * scale + yOff)
                cubicTo(
                    cx - 46f * scale, baseY - 26f * scale + yOff,
                    cx - 38f * scale, baseY - 2f * scale + yOff,
                    cx, baseY - 2f * scale + yOff
                )
                cubicTo(
                    cx + 38f * scale, baseY - 2f * scale + yOff,
                    cx + 46f * scale, baseY - 26f * scale + yOff,
                    cx + 32f * scale, baseY - 58f * scale + yOff
                )
                close()
            }
            drawPath(
                bodyPath,
                brush = Brush.verticalGradient(
                    listOf(FoxOrange, FoxOrangeDark),
                    startY = baseY - 62f * scale + yOff,
                    endY = baseY + yOff
                )
            )

            // Fluffy cream chest fur
            val chestPath = Path().apply {
                moveTo(cx - 18f * scale, baseY - 58f * scale + yOff)
                cubicTo(
                    cx - 28f * scale, baseY - 38f * scale + yOff,
                    cx - 20f * scale, baseY - 12f * scale + yOff,
                    cx, baseY - 12f * scale + yOff
                )
                cubicTo(
                    cx + 20f * scale, baseY - 12f * scale + yOff,
                    cx + 28f * scale, baseY - 38f * scale + yOff,
                    cx + 18f * scale, baseY - 58f * scale + yOff
                )
                close()
            }
            drawPath(chestPath, FoxCream)

            // Legs + dark brown paws
            drawRoundRect(
                color = FoxOrangeDark,
                topLeft = Offset(cx - 24f * scale, baseY - 30f * scale + yOff),
                size = Size(16f * scale, 26f * scale),
                cornerRadius = CornerRadius(8f * scale, 8f * scale)
            )
            drawRoundRect(
                color = FoxOrangeDark,
                topLeft = Offset(cx + 8f * scale, baseY - 30f * scale + yOff),
                size = Size(16f * scale, 26f * scale),
                cornerRadius = CornerRadius(8f * scale, 8f * scale)
            )
            drawOval(
                color = FoxBrown,
                topLeft = Offset(cx - 26f * scale, baseY - 12f * scale + yOff),
                size = Size(20f * scale, 13f * scale)
            )
            drawOval(
                color = FoxBrown,
                topLeft = Offset(cx + 6f * scale, baseY - 12f * scale + yOff),
                size = Size(20f * scale, 13f * scale)
            )

            // Head & Ears
            val headCy = baseY - 98f * scale + yOff
            drawFoxEar(cx, headCy, scale, isLeft = true)
            drawFoxEar(cx, headCy, scale, isLeft = false)

            // Orange head silhouette with fluffy cheeks
            val headPath = Path().apply {
                moveTo(cx, headCy - 46f * scale)
                cubicTo(
                    cx + 42f * scale, headCy - 46f * scale,
                    cx + 62f * scale, headCy - 18f * scale,
                    cx + 60f * scale, headCy + 8f * scale
                )
                cubicTo(
                    cx + 68f * scale, headCy + 26f * scale,
                    cx + 40f * scale, headCy + 46f * scale,
                    cx, headCy + 46f * scale
                )
                cubicTo(
                    cx - 40f * scale, headCy + 46f * scale,
                    cx - 68f * scale, headCy + 26f * scale,
                    cx - 60f * scale, headCy + 8f * scale
                )
                cubicTo(
                    cx - 62f * scale, headCy - 18f * scale,
                    cx - 42f * scale, headCy - 46f * scale,
                    cx, headCy - 46f * scale
                )
                close()
            }
            drawPath(
                headPath,
                brush = Brush.verticalGradient(
                    listOf(FoxOrangeLight, FoxOrange),
                    startY = headCy - 46f * scale,
                    endY = headCy + 46f * scale
                )
            )

            // Cream lower face / cheeks
            val cheekPath = Path().apply {
                moveTo(cx - 58f * scale, headCy + 10f * scale)
                cubicTo(
                    cx - 32f * scale, headCy + 6f * scale,
                    cx - 16f * scale, headCy + 24f * scale,
                    cx, headCy + 16f * scale
                )
                cubicTo(
                    cx + 16f * scale, headCy + 24f * scale,
                    cx + 32f * scale, headCy + 6f * scale,
                    cx + 58f * scale, headCy + 10f * scale
                )
                cubicTo(
                    cx + 52f * scale, headCy + 34f * scale,
                    cx + 26f * scale, headCy + 47f * scale,
                    cx, headCy + 47f * scale
                )
                cubicTo(
                    cx - 26f * scale, headCy + 47f * scale,
                    cx - 52f * scale, headCy + 34f * scale,
                    cx - 58f * scale, headCy + 10f * scale
                )
                close()
            }
            drawPath(cheekPath, FoxCream)

            // Soft rosy cheeks
            drawOval(
                color = Color(0xFFF6A5A5).copy(alpha = 0.42f),
                topLeft = Offset(cx - 44f * scale, headCy + 14f * scale),
                size = Size(18f * scale, 10f * scale)
            )
            drawOval(
                color = Color(0xFFF6A5A5).copy(alpha = 0.42f),
                topLeft = Offset(cx + 26f * scale, headCy + 14f * scale),
                size = Size(18f * scale, 10f * scale)
            )

            // Eyes — happy curved smile eyes when connected; bright sparkling eyes when ready to scan
            if (connected) {
                val leftEye = Path().apply {
                    moveTo(cx - 34f * scale, headCy + 6f * scale)
                    quadraticTo(cx - 24f * scale, headCy - 7f * scale, cx - 14f * scale, headCy + 6f * scale)
                }
                val rightEye = Path().apply {
                    moveTo(cx + 14f * scale, headCy + 6f * scale)
                    quadraticTo(cx + 24f * scale, headCy - 7f * scale, cx + 34f * scale, headCy + 6f * scale)
                }
                drawPath(leftEye, FoxBrown, style = Stroke(width = 4.6f * scale, cap = StrokeCap.Round))
                drawPath(rightEye, FoxBrown, style = Stroke(width = 4.6f * scale, cap = StrokeCap.Round))
            } else {
                // Cute glossy kawaii eyes
                val eyeRadius = if (isConnecting) 7.5f * scale else 8.5f * scale
                drawCircle(FoxBrown, radius = eyeRadius, center = Offset(cx - 24f * scale, headCy + 2f * scale))
                drawCircle(FoxBrown, radius = eyeRadius, center = Offset(cx + 24f * scale, headCy + 2f * scale))
                drawCircle(Color.White, radius = 3.0f * scale, center = Offset(cx - 21f * scale, headCy - 1f * scale))
                drawCircle(Color.White, radius = 3.0f * scale, center = Offset(cx + 27f * scale, headCy - 1f * scale))
            }

            // Little brown nose
            drawOval(
                color = FoxBrown,
                topLeft = Offset(cx - 7.5f * scale, headCy + 11f * scale),
                size = Size(15f * scale, 10f * scale)
            )

            // Happy open mouth + tiny tongue
            val mouthPath = Path().apply {
                moveTo(cx - 12f * scale, headCy + 24f * scale)
                quadraticTo(cx, headCy + 38f * scale, cx + 12f * scale, headCy + 24f * scale)
                close()
            }
            drawPath(mouthPath, Color(0xFF7D3428))
            val tonguePath = Path().apply {
                moveTo(cx - 6f * scale, headCy + 30f * scale)
                quadraticTo(cx, headCy + 26f * scale, cx + 6f * scale, headCy + 30f * scale)
                quadraticTo(cx, headCy + 36f * scale, cx - 6f * scale, headCy + 30f * scale)
                close()
            }
            drawPath(tonguePath, Color(0xFFF28B92))
        }
    }
}

private fun DrawScope.drawFoxEar(cx: Float, headCy: Float, scale: Float, isLeft: Boolean) {
    val dir = if (isLeft) -1f else 1f
    val outer = Path().apply {
        moveTo(cx + dir * 16f * scale, headCy - 30f * scale)
        lineTo(cx + dir * 48f * scale, headCy - 66f * scale)
        quadraticTo(
            cx + dir * 56f * scale, headCy - 72f * scale,
            cx + dir * 58f * scale, headCy - 56f * scale
        )
        lineTo(cx + dir * 56f * scale, headCy - 4f * scale)
        close()
    }
    drawPath(outer, FoxBrown)
    drawPath(outer, FoxBrown, style = Stroke(width = 4f * scale, join = StrokeJoin.Round))

    val inner = Path().apply {
        moveTo(cx + dir * 24f * scale, headCy - 26f * scale)
        lineTo(cx + dir * 46f * scale, headCy - 54f * scale)
        lineTo(cx + dir * 48f * scale, headCy - 12f * scale)
        close()
    }
    drawPath(
        inner,
        brush = Brush.verticalGradient(
            listOf(FoxOrange, FoxOrangeLight),
            startY = headCy - 54f * scale,
            endY = headCy - 10f * scale
        )
    )
}
